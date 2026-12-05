import React, { useEffect, useState } from 'react';
import { Printer, Receipt as ReceiptIcon, CreditCard, Undo2, ChevronRight } from 'lucide-react';
import usePagination from '../usePagination';
import Modal from './Modal';
import { api } from '../services/api';
import { money, shortRef } from '../utils';
import { ErrorNotice, Loading, EmptyState, Pagination } from './UI';

// Every money movement on a booking, as receipts: payments (first payment and any extra payment after a change),
// refunds (credit notes after a change, refunds after cancellation) and paid cancellation fees.
const optional = promise => promise.catch(error => { if (error.status === 404) return null; throw error; });
const amount = value => Number(value || 0).toLocaleString('en-KZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Long system references are shortened on screen (full value in the tooltip), like real till receipts.
const shortNo = value => value && value.length > 22 ? `${value.slice(0, 13)}…${value.slice(-6)}` : value;
const stamp = value => value ? new Date(value).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

function itemLines(pricing) {
  if (!pricing) return [];
  const lines = [];
  if (pricing.rental) lines.push({ name: pricing.rental.name || pricing.premiseName, detail: `${Number(pricing.durationHours).toLocaleString('en-KZ', { maximumFractionDigits: 2 })} h × ${amount(pricing.rental.unitPrice)}`, value: pricing.rental.amount });
  for (const line of pricing.services || []) lines.push({ name: line.name, detail: `${line.quantity} × ${amount(line.unitPrice)}`, value: line.amount });
  if (Number(pricing.rentalDiscount) > 0) lines.push({ name: `Rental promotion ${pricing.promotionPercent}%`, value: -pricing.rentalDiscount });
  return lines;
}

// Turns invoices, credit notes and the cancellation statement into one list of receipts, newest first.
export function buildReceipts(invoices, statement) {
  const receipts = [];
  for (const invoice of invoices || []) {
    if (invoice.receipt) {
      const previous = Number(invoice.previousPaidAmount) || 0;
      receipts.push({
        id: invoice.receipt.id, kind: 'payment', title: (invoice.revision || 1) > 1 ? 'Payment receipt · booking change' : 'Payment receipt',
        number: invoice.receipt.reference, date: invoice.receipt.paidAt, invoice: invoice.number, client: invoice.clientName, demo: invoice.receipt.isDemo,
        items: itemLines(invoice.pricing),
        totals: [{ label: 'Order total', value: invoice.pricing?.totalAmount }, ...(previous > 0 ? [{ label: 'Previously paid', value: -previous }] : [])],
        result: { label: 'Paid', value: invoice.receipt.amount }, method: invoice.receipt.isDemo ? 'Card · demo' : 'Card',
      });
    }
    if (invoice.documentType === 'credit-note' && !invoice.voidedAt) {
      receipts.push({
        id: invoice.id, kind: 'refund', title: 'Refund receipt · booking change', number: invoice.number, date: invoice.settledAt || invoice.createdAt,
        invoice: invoice.number, client: invoice.clientName, demo: invoice.isDemo,
        items: [{ name: 'Booking changed to a lower price', detail: `Revision ${invoice.revision || 1}`, value: null }],
        totals: [{ label: 'New order total', value: invoice.pricing?.totalAmount }, { label: 'Previously paid', value: invoice.previousPaidAmount }],
        result: { label: 'Refunded', value: Math.abs(Number(invoice.totalAmount)) }, method: invoice.isDemo ? 'Card · demo' : 'Card',
      });
    }
  }
  if (statement?.settledAt && (Number(statement.refundAmount) > 0 || Number(statement.amountDue) > 0)) {
    const refund = Number(statement.refundAmount) > 0;
    receipts.push({
      id: statement.id, kind: refund ? 'refund' : 'fee', title: refund ? 'Refund receipt · cancellation' : 'Cancellation fee receipt',
      number: statement.settlementReference || statement.number, date: statement.settledAt, invoice: statement.number, demo: statement.isDemo,
      items: [{ name: 'Booking cancelled', detail: statement.isLate ? 'After the change deadline' : 'Before the change deadline', value: null }],
      // Refund: what was paid, minus the fee. Fee: the fee charged, minus what was already paid.
      totals: refund
        ? [{ label: 'Paid before cancellation', value: statement.paidAmount }, { label: `Cancellation fee ${statement.ratePercent}%`, value: -statement.penaltyAmount }]
        : [{ label: `Cancellation fee ${statement.ratePercent}%`, value: statement.penaltyAmount }, ...(Number(statement.paidAmount) > 0 ? [{ label: 'Paid before cancellation', value: -statement.paidAmount }] : [])],
      result: refund ? { label: 'Refunded', value: statement.refundAmount } : { label: 'Paid', value: statement.amountDue },
      method: statement.isDemo ? 'Card · demo' : 'Card',
    });
  }
  return receipts.sort((a, b) => new Date(b.date) - new Date(a.date));
}

// A receipt laid out like a real till receipt: shop header, dashed separators, item lines, totals, payment line.
export function ReceiptPaper({ receipt, order, printing = false, onPrint }) {
  return <article className={`receipt-paper is-${receipt.kind} ${printing ? 'is-printing' : ''}`} aria-label={receipt.title}>
    <header className="receipt-head"><strong>HAPPY HOLIDAY</strong><span>Event spaces & services</span></header>
    <p className="receipt-title">{receipt.title}</p>
    <dl className="receipt-meta">
      <div><dt>No.</dt><dd title={receipt.number}>{printing ? receipt.number : shortNo(receipt.number)}</dd></div>
      <div><dt>Date</dt><dd>{stamp(receipt.date)}</dd></div>
      {order && <div><dt>Booking</dt><dd>{shortRef(order.id)}</dd></div>}
      {receipt.invoice && receipt.invoice !== receipt.number && <div><dt>Document</dt><dd title={receipt.invoice}>{printing ? receipt.invoice : shortNo(receipt.invoice)}</dd></div>}
      {receipt.client && <div><dt>Client</dt><dd>{receipt.client}</dd></div>}
    </dl>
    <div className="receipt-rule" aria-hidden="true" />
    <ul className="receipt-items">{receipt.items.map((item, index) => <li key={index}><span className="receipt-item-name">{item.name}</span>
      {item.value !== null && item.value !== undefined && <span className="receipt-item-value">{Number(item.value) < 0 ? '−' : ''}{amount(Math.abs(item.value))}</span>}
      {item.detail && <span className="receipt-item-detail">{item.detail}</span>}</li>)}</ul>
    <div className="receipt-rule" aria-hidden="true" />
    <dl className="receipt-totals">{receipt.totals.filter(line => line.value !== undefined && line.value !== null).map(line => <div key={line.label}><dt>{line.label}</dt><dd>{Number(line.value) < 0 ? '−' : ''}{amount(Math.abs(line.value))}</dd></div>)}</dl>
    <div className="receipt-result"><span>{receipt.result.label}</span><strong>KZT {amount(receipt.result.value)}</strong></div>
    <dl className="receipt-meta"><div><dt>Payment method</dt><dd>{receipt.method}</dd></div><div><dt>Currency</dt><dd>KZT</dd></div></dl>
    <div className="receipt-rule" aria-hidden="true" />
    <footer className="receipt-foot"><span>Thank you for choosing Happy Holiday!</span>{receipt.demo && <span>Demo transaction · no money was moved</span>}</footer>
    {onPrint && <button type="button" className="button secondary small-button receipt-print" onClick={onPrint}><Printer size={15} aria-hidden="true" />Print receipt</button>}
  </article>;
}

// Prints one receipt only: everything else on the page is hidden by the print stylesheet while this runs.
function printReceipt(id, setPrinting) {
  setPrinting(id);
  document.body.classList.add('printing-receipt');
  requestAnimationFrame(() => {
    window.print();
    document.body.classList.remove('printing-receipt');
    setPrinting(null);
  });
}

const kindLabel = { payment: 'Payment', refund: 'Refund', fee: 'Cancellation fee' };
const FILTERS = [['all', 'All'], ['payment', 'Payments'], ['refund', 'Refunds'], ['fee', 'Fees']];
const SORTS = {
  newest: ['Newest first', (a, b) => new Date(b.date) - new Date(a.date)],
  oldest: ['Oldest first', (a, b) => new Date(a.date) - new Date(b.date)],
  amount: ['Largest amount', (a, b) => Number(b.result.value) - Number(a.result.value)],
};
const kindIcon = { payment: CreditCard, refund: Undo2, fee: ReceiptIcon };
const shortDate = value => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const useNarrow = () => {
  const query = '(max-width: 900px)', [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => { const list = window.matchMedia(query), change = () => setNarrow(list.matches); list.addEventListener('change', change); return () => list.removeEventListener('change', change); }, []);
  return narrow;
};

// Compact list of receipts (paged, no long scroll) + one selected receipt shown as paper.
// Desktop: the paper sits beside the list. Phone: tapping a row opens the paper in a dialog.
export default function Receipts({ order, token, version = 0 }) {
  const [state, setState] = useState({ loading: true, error: '', receipts: [] }), [printing, setPrinting] = useState(null), [retry, setRetry] = useState(0);
  const [selectedId, setSelectedId] = useState(null), [dialogOpen, setDialogOpen] = useState(false), narrow = useNarrow();
  const [filter, setFilter] = useState('all'), [sort, setSort] = useState('newest');
  useEffect(() => {
    const abort = new AbortController();
    setState(previous => ({ ...previous, loading: true, error: '' }));
    Promise.all([optional(api.invoices.history(token, order.id, abort.signal)), order.status === 'cancelled' ? optional(api.cancellations.get(token, order.id, abort.signal)) : null])
      .then(([invoices, statement]) => { if (!abort.signal.aborted) setState({ loading: false, error: '', receipts: buildReceipts(invoices, statement) }); })
      .catch(error => { if (!abort.signal.aborted) setState(previous => ({ ...previous, loading: false, error: error.message })); });
    return () => abort.abort();
  }, [token, order.id, order.status, order.revision, order.paidAmount, order.settlement?.status, version, retry]);
  const { loading, error, receipts } = state;
  const shown = receipts.filter(item => filter === 'all' || item.kind === filter).sort(SORTS[sort][1]);
  const pagination = usePagination(shown, `${order.id}|${filter}|${sort}`, 5);
  if (loading && !receipts.length) return <Loading label="Loading receipts…" rows={2} />;
  // The preview always shows a receipt from the current filter; the first one if the chosen one is filtered out.
  const selected = shown.find(item => item.id === selectedId) || shown[0];
  const count = key => key === 'all' ? receipts.length : receipts.filter(item => item.kind === key).length;
  const paid = receipts.filter(item => item.kind !== 'refund').reduce((sum, item) => sum + Number(item.result.value), 0);
  const refunded = receipts.filter(item => item.kind === 'refund').reduce((sum, item) => sum + Number(item.result.value), 0);
  const choose = id => { setSelectedId(id); if (narrow) setDialogOpen(true); };
  const paper = selected && <ReceiptPaper receipt={selected} order={order} printing={printing === selected.id} onPrint={() => printReceipt(selected.id, setPrinting)} />;
  return <section className="receipts-panel"><ErrorNotice message={error} onRetry={() => setRetry(value => value + 1)} />
    {!receipts.length ? !error && <EmptyState icon={ReceiptIcon} title="No receipts yet" description="A receipt appears here after each payment or refund on this booking." />
      : <><dl className="receipts-summary"><div><dt>Paid</dt><dd>{money(paid)}</dd></div><div><dt>Refunded</dt><dd>{money(refunded)}</dd></div><div><dt>Net paid</dt><dd>{money(paid - refunded)}</dd></div></dl>
        <div className="receipts-layout">
          <div className="receipts-index">
            <div className="receipts-toolbar">
              <div className="chip-row" role="group" aria-label="Show receipts">{FILTERS.filter(([key]) => key === 'all' || count(key) > 0).map(([key, label]) => <button key={key} type="button" className={`chip ${filter === key ? 'selected' : ''}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}<span>{count(key)}</span></button>)}</div>
              <label className="receipts-sort"><span className="sr-only">Sort receipts</span><select value={sort} onChange={event => setSort(event.target.value)}>{Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select></label>
            </div>
            <ul className="receipt-rows" aria-label={`${shown.length} receipts`}>{pagination.items.map(receipt => { const Icon = kindIcon[receipt.kind], active = !narrow && receipt.id === selected?.id;
              return <li key={receipt.id}><button type="button" className={`receipt-row is-${receipt.kind} ${active ? 'active' : ''}`} aria-current={active ? 'true' : undefined} onClick={() => choose(receipt.id)}>
                <span className="receipt-row-icon" aria-hidden="true"><Icon size={16} /></span>
                <span className="receipt-row-text"><strong>{kindLabel[receipt.kind]}</strong><span>{shortDate(receipt.date)}</span></span>
                <span className="receipt-row-amount">{receipt.kind === 'refund' ? '−' : ''}{money(receipt.result.value)}</span>
                {narrow && <ChevronRight size={16} aria-hidden="true" />}</button></li>; })}</ul>
            <Pagination pagination={pagination} />
          </div>
          {!narrow && <div className="receipts-preview">{paper}</div>}
        </div>
        {narrow && <Modal isOpen={dialogOpen} onClose={() => setDialogOpen(false)} title={selected ? kindLabel[selected.kind] + ' receipt' : 'Receipt'}>{paper}</Modal>}</>}
  </section>;
}
