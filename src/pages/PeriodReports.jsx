import React, { useState } from 'react';
import { Download, Printer, RefreshCw } from 'lucide-react';
import { EmptyState, ErrorNotice, Loading, Pagination } from '../components/UI';
import usePagination from '../usePagination';
import useLiveData from '../useLiveData';
import { api } from '../services/api';
import { money, dateTime, shortRef } from '../utils';
import DateRangePicker, { presetRanges, formatRange } from '../components/DateRangePicker';
import BusyPeriods from '../components/BusyPeriods';
import ReviewsExplorer from '../components/ReviewsExplorer';
import { StarDisplay, ratingWords } from '../components/StarRating';

const number = value => Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const percent = value => `${number(Number(value) * 100)}%`;

// Story 18.2 is biannual by definition, so the audit and CSV keep their own half-year choice.
export function Maintenance({ token, onChanged }) {
  const now = new Date(), [year, setYear] = useState(now.getUTCFullYear()), [half, setHalf] = useState(now.getUTCMonth() < 6 ? 1 : 2);
  const live = useLiveData(signal => api.reports.audit(token, year, half, signal), [token, year, half]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState(''), [downloading, setDownloading] = useState(false);
  const download = async () => {
    if (downloading) return; setDownloading(true); setError('');
    try {
      const blob = await api.reports.export(token, year, half);
      const url = URL.createObjectURL(blob), anchor = document.createElement('a');
      anchor.href = url; anchor.download = `happy-holiday-${year}-H${half}.csv`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(err.message); } finally { setDownloading(false); }
  };
  const years = Array.from({ length: 6 }, (_, i) => now.getUTCFullYear() - 4 + i);
  const run = async action => {
    if (busy) return; setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.reports[action](token);
      setMessage(action === 'complete' ? `${result.completed} paid bookings completed. ${result.expired ?? 0} unpaid bookings expired.` : `${result.archived} closed bookings archived. ${result.expiredChanges} stale change requests expired.`);
      live.refresh(); onChanged();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <section className="panel policy-panel"><h2>Biannual audit and maintenance</h2>
    <div className="report-controls"><label className="field">Half-year<select value={`${year}-${half}`} onChange={event => { const [y, h] = event.target.value.split('-').map(Number); setYear(y); setHalf(h); }}>{years.flatMap(y => [1, 2].map(h => <option key={`${y}-${h}`} value={`${y}-${h}`}>{h === 1 ? 'January – June' : 'July – December'} {y}</option>)).reverse()}</select></label>
      <button className="button secondary" onClick={download} disabled={downloading}><Download size={16} />{downloading ? 'Exporting…' : 'Export half-year CSV'}</button></div>
    <ErrorNotice message={live.error || error} onRetry={live.refresh} />
    {live.busy && !live.data ? <Loading label="Loading database audit…" /> : live.data && <><dl className="details-grid">
      <div><dt>Orders starting in this half-year</dt><dd>{live.data.ordersInPeriod}</dd></div><div><dt>Invalid rental periods</dt><dd>{live.data.invalidPeriods}</dd></div>
      <div><dt>Paid bookings ready to complete</dt><dd>{live.data.paidOrdersReadyToComplete}</dd></div><div><dt>Closed bookings to archive</dt><dd>{live.data.terminalOrdersToArchive}</dd></div>
      <div><dt>Unpaid bookings ready to expire</dt><dd>{live.data.endedUnpaidOrders ?? 0}</dd></div><div><dt>Archived unpaid bookings</dt><dd>{live.data.expiredUnpaidOrders}</dd></div>
      <div><dt>Ended bookings with a payment on record</dt><dd>{live.data.endedPartiallyPaidOrders ?? 0}</dd></div><div><dt>Historical confirmations without receipts</dt><dd>{live.data.legacyConfirmedWithoutReceipt}</dd></div>
      <div><dt>Pending refunds</dt><dd>{money(live.data.pendingRefunds)}</dd></div><div><dt>Outstanding penalties</dt><dd>{money(live.data.outstandingPenalties)}</dd></div></dl>
      <p className="small muted">{live.data.note}</p><p className="small muted">Paid bookings complete and unpaid bookings expire after the rental ends. Bookings with a payment on record and a balance due are flagged for review.</p>
      <div className="row-actions"><button className="button secondary" disabled={busy} onClick={() => run('complete')}>Process ended bookings</button><button className="button secondary" disabled={busy} onClick={() => run('archive')}>Archive closed history</button></div>
      {message && <p role="status">{message}</p>}{live.data.recentRuns.length > 0 && <details><summary>Recent maintenance runs</summary>{live.data.recentRuns.map((run, i) => <p className="small" key={i}>{dateTime(run.at)} · {run.details}</p>)}</details>}
    </>}
  </section>;
}

const DETAIL_TABLES = [['venues', 'Venues'], ['months', 'Months'], ['locations', 'Locations'], ['services', 'Services']];

// Period report: totals and busy periods first; the four detail tables share one slot (pick one) instead of one long scroll.
export function PeriodReport({ token, refreshVersion, orders = [], range, onRangeChange }) {
  const [table, setTable] = useState('venues');
  const utcDay = (date, extra = 0) => new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + extra)).toISOString();
  const from = utcDay(range.from), to = utcDay(range.to, 1);
  const live = useLiveData(signal => api.reports.analytics(token, from, to, signal), [token, from, to, refreshVersion]);
  const report = live.data;
  const rows = report ? { venues: report.venues, months: report.months, locations: report.locations, services: report.services }[table] : [];
  const pagination = usePagination(rows, `${table}|${from}|${to}`);
  return <section className="reports-view" aria-label="Period report">
    <div className="report-controls"><DateRangePicker value={range} onChange={onRangeChange} />
      <button className="button secondary" onClick={live.refresh} disabled={live.busy}><RefreshCw size={16} />Refresh report</button><button className="button secondary" onClick={() => window.print()} disabled={!report || live.busy}><Printer size={16} />Print / save PDF</button></div>
    <ErrorNotice message={live.error} onRetry={live.refresh} />
    {live.busy && !report ? <Loading label="Calculating report…" /> : report && <><p className="small muted">{formatRange(range)} · {report.scope} · Report months use UTC · Snapshot {dateTime(report.checkedAt)}{live.busy ? ' · Refreshing…' : ''}</p>
      <div className="stat-grid">{[
        ['Bookings', report.totals.bookings, `${report.totals.cancelled} cancelled`],
        ['Reserved venue hours', number(report.totals.occupiedHours), `${percent(report.totals.availableHours ? report.totals.occupiedHours / report.totals.availableHours : 0)} of listed venue hours`],
        ['Net recorded payments', money(report.totals.netRecorded), 'Includes demo settlements; no bank reconciliation'],
        ['Refunds still pending', money(report.totals.pendingRefunds), `${money(report.totals.outstandingPenalties)} in outstanding penalties`],
      ].map(([label, value, note]) => <section className="panel stat-card" key={label}><span>{label}</span><strong>{value}</strong><p>{note}</p></section>)}</div>
      <BusyPeriods orders={orders} range={range} venues={report.venues} />
      <section className="report-details"><div className="section-heading report-details-head"><h2>Details</h2><div className="segmented" role="group" aria-label="Report table">{DETAIL_TABLES.map(([key, label]) => <button key={key} type="button" aria-pressed={table === key} className={table === key ? 'selected' : ''} onClick={() => setTable(key)}>{label}<span>{{ venues: report.venues, months: report.months, locations: report.locations, services: report.services }[key].length}</span></button>)}</div></div>
        <p className="small muted report-scroll-hint">Swipe tables sideways to see all columns.</p>
        {table === 'venues' && <div className="table-card"><table><caption className="sr-only">Reserved and paid venue hours in this period</caption><thead><tr><th>Venue</th><th>Bookings</th><th>Reserved hours</th><th>Paid hours</th><th>Idle hours</th><th>Utilization</th><th>Order value</th></tr></thead><tbody>{(table === 'venues' ? pagination.items : report.venues).map(venue => <tr key={venue.id}><td><strong>{venue.name}</strong><span className="cell-secondary">{venue.address}</span></td><td>{venue.bookings}</td><td>{number(venue.occupiedHours)}</td><td>{number(venue.paidHours)}</td><td>{number(venue.availableHours - venue.occupiedHours)}</td><td>{percent(venue.utilization)}<meter className="report-meter" min={0} max={1} value={venue.utilization} aria-label={`${venue.name} utilization`} /></td><td>{money(venue.orderValue)}</td></tr>)}</tbody></table>{!report.venues.length && <EmptyState title="No venues listed" description="Add venues in Administration." />}</div>}
        {table === 'months' && <div className="table-card"><table><caption className="sr-only">Monthly booking demand and recorded financial movements</caption><thead><tr><th>Month (UTC)</th><th>Bookings</th><th>Reserved hours</th><th>Payments</th><th>Change credits</th><th>Cancellation refunds</th><th>Penalty collections</th><th>Net recorded</th></tr></thead><tbody>{(table === 'months' ? pagination.items : report.months).map(month => <tr key={month.month}><td>{month.month}</td><td>{month.bookings}</td><td>{number(month.occupiedHours)}</td><td>{money(month.grossPayments)}</td><td>{money(month.credits)}</td><td>{money(month.refunds)}</td><td>{money(month.penaltyCollections)}</td><td>{money(month.netRecorded)}</td></tr>)}</tbody></table></div>}
        {table === 'locations' && <div className="table-card"><table><caption className="sr-only">Location demand by registered address</caption><thead><tr><th>Address</th><th>Venues</th><th>Bookings</th><th>Reserved hours</th><th>Utilization</th></tr></thead><tbody>{(table === 'locations' ? pagination.items : report.locations).map(location => <tr key={location.address}><td>{location.address}</td><td>{location.venues}</td><td>{location.bookings}</td><td>{number(location.occupiedHours)}</td><td>{percent(location.utilization)}</td></tr>)}</tbody></table></div>}
        {table === 'services' && <div className="table-card"><table><caption className="sr-only">Services booked for events starting in the selected period</caption><thead><tr><th>Service</th><th>Bookings</th><th>Units</th><th>Order value</th></tr></thead><tbody>{(table === 'services' ? pagination.items : report.services).map(service => <tr key={service.serviceId + service.name}><td>{service.name}</td><td>{service.bookings}</td><td>{service.units}</td><td>{money(service.orderValue)}</td></tr>)}</tbody></table>{!report.services.length && <EmptyState title="No service demand in this period" description="Choose another period to view booked services." />}</div>}
        <Pagination pagination={pagination} />
      </section>
      <p className="small muted table-footnote">{report.definitions}</p>
    </>}
  </section>;
}

// Ratings and the latest client feedback, with the full reviews explorer one click away.
export function RatingsFeedback({ token, refreshVersion, venues, services, isAdmin }) {
  const [explorer, setExplorer] = useState(null);
  const ratings = useLiveData(signal => api.reviews.summary(token, signal), [token, refreshVersion]);
  const feedback = useLiveData(signal => api.reviews.feedback(token, { page: 1, pageSize: 3, sort: 'newest' }, signal), [token, refreshVersion]);
  const rated = ratings.data ? [...ratings.data.venues.map(item => ({ ...item, id: item.premiseId, type: 'Venue', name: venues.find(v => v.id === item.premiseId)?.name || 'Historical venue' })), ...ratings.data.services.map(item => ({ ...item, id: item.serviceId, type: 'Service', name: services.find(s => s.id === item.serviceId)?.name || 'Historical service' }))] : [];
  const pagination = usePagination(rated, 'ratings', 8);
  return <section className="reports-view" aria-label="Ratings and feedback">
    <section><div className="section-heading"><h2>Venue and service ratings</h2></div><ErrorNotice message={ratings.error} onRetry={ratings.refresh} />{ratings.busy && !ratings.data ? <Loading label="Loading ratings…" /> : ratings.data && <div className="table-card"><table><caption className="sr-only">Anonymous catalogue rating aggregates</caption><thead><tr><th>Venue / service</th><th>Type</th><th>Reviews</th><th>Average rating</th><th><span className="sr-only">Reviews</span></th></tr></thead><tbody>{pagination.items.map(item => <tr key={item.type + item.id}><td><button type="button" className="link-button" onClick={() => setExplorer(item.type === 'Venue' ? { premiseId: item.id } : { serviceId: item.id })}>{item.name}</button></td><td>{item.type}</td><td>{item.count}</td><td><span className="rating-cell"><StarDisplay value={Math.round(item.average)} size={14} />{number(item.average)} / 5</span></td><td><button type="button" className="button secondary small-button" onClick={() => setExplorer(item.type === 'Venue' ? { premiseId: item.id } : { serviceId: item.id })}>Read reviews</button></td></tr>)}</tbody></table>{!ratings.data.venues.length && !ratings.data.services.length && <EmptyState title="No reviews yet" description="Completed-event reviews will appear here." />}</div>}{ratings.data && <Pagination pagination={pagination} />}</section>
    <section><div className="section-heading"><h2>Client feedback</h2><span className="small muted">{isAdmin ? 'All reviewed bookings' : 'Assigned bookings only'}</span></div><ErrorNotice message={feedback.error} onRetry={feedback.refresh} />{feedback.data && <>{feedback.data.total === 0 ? <EmptyState title="No reviews yet" description="Reviews appear after clients rate completed events." /> : <><p className="small muted">Latest {Math.min(3, feedback.data.total)} of {feedback.data.total} · average {Number(feedback.data.average || 0).toFixed(1)} / 5</p>
      <div className="feedback-list">{feedback.data.items.map(review => <article className="panel feedback-card" key={review.id}><div className="feedback-card-top"><StarDisplay value={review.rating} size={15} /><strong>{ratingWords[review.rating]}</strong><span className="small muted">{review.venue}</span></div><p>{review.comment || <span className="muted">No written comment.</span>}</p><p className="small muted">{shortRef(review.orderId)} · {dateTime(review.submittedAt)}</p></article>)}</div>
      <button type="button" className="button primary" onClick={() => setExplorer({})}>View all {feedback.data.total} reviews</button></>}</>}</section>
    <ReviewsExplorer isOpen={Boolean(explorer)} onClose={() => setExplorer(null)} token={token} venues={venues} services={services} initial={explorer || {}} />
  </section>;
}

export { presetRanges };
