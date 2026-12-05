import React, { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, Printer } from 'lucide-react';
import EventTimeline from './EventTimeline';
import { StarRating, StarDisplay, ServiceRatings, ratingWords } from './StarRating';
import { api } from '../services/api';
import useLiveData from '../useLiveData';
import { ErrorNotice, Loading } from './UI';
import { dateTime, money } from '../utils';
import { canReview } from '../lifecycle';

const optional = promise => promise.catch(error => { if (error.status === 404) return null; throw error; });
export function ClientSchedule({ order, token, refreshVersion }) {
  const live = useLiveData(signal => optional(api.execution.schedule(token, order.id, signal)), [token, order.id, order.revision, refreshVersion], 10000);
  return <section className="printable-document"><ErrorNotice message={live.error} onRetry={live.refresh} />{live.busy && !live.data ? <Loading label="Loading event schedule…" />
    : live.data ? <EventTimeline schedule={live.data} />
      : !live.error && <div className="timeline-empty"><CalendarClock size={28} aria-hidden="true" /><h3>Your schedule is being prepared</h3><p className="muted">Your manager publishes the final event-day plan after payment. You will get a notification as soon as it is ready.</p></div>}</section>;
}

export function CancellationStatement({ order, token, staff, refreshVersion, onSettled }) {
  const live = useLiveData(signal => optional(api.cancellations.get(token, order.id, signal)), [token, order.id, refreshVersion]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const statement = live.data;
  const settle = async () => {
    if (busy) return; setBusy(true); setError('');
    try { await api.cancellations.settle(token, order.id); live.refresh(); onSettled?.(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <section className="printable-document"><ErrorNotice message={live.error || error} onRetry={live.refresh} />{live.busy && !statement ? <Loading label="Loading cancellation statement…" /> : statement ? <>
    <div className="section-heading"><h3>Cancellation statement</h3><button className="button secondary small-button" onClick={() => window.print()}><Printer size={15} />Print / save PDF</button></div>
    <p className="reference">{statement.number}</p><p className="small muted">Issued {dateTime(statement.createdAt)} · Booking revision {statement.orderRevision}</p>
    <dl className="details-grid"><div><dt>Order value</dt><dd>{money(statement.orderAmount)}</dd></div><div><dt>Payment applied</dt><dd>{money(statement.paidAmount)}</dd></div><div><dt>Penalty ({statement.ratePercent}%)</dt><dd>{money(statement.penaltyAmount)}</dd></div><div><dt>Refund due</dt><dd>{money(statement.refundAmount)}</dd></div><div><dt>Additional amount due</dt><dd>{money(statement.amountDue)}</dd></div><div><dt>Settlement</dt><dd>{statement.status === 'settled' ? 'Settled' : statement.status === 'refund-pending' ? 'Refund pending' : 'Payment due'}</dd></div></dl>
    {statement.reason && <p><strong>Cancellation reason:</strong> {statement.reason}</p>}
    {statement.settledAt ? <p className="notice notice-info">{statement.isDemo ? 'Demo settlement recorded. No money was transferred.' : 'No further payment or refund is required.'} {dateTime(statement.settledAt)} {statement.settlementReference}</p>
      : <><p className="notice notice-warning">{statement.refundAmount > 0 ? 'Your manager must process the refund separately.' : 'The cancellation penalty remains due.'} Demo settlement does not move real money.</p>
        {statement.demoSettlementEnabled && (staff || statement.amountDue > 0) && <button className="button primary" disabled={busy} onClick={settle}>{busy ? 'Recording…' : statement.refundAmount > 0 ? 'Record demo refund' : 'Pay outstanding penalty · Demo'}</button>}
        {!statement.demoSettlementEnabled && <p className="small muted">Settlement is unavailable until a real payment provider is configured.</p>}</>}
  </> : !live.error && <p className="notice notice-info">No cancellation statement was recorded for this historical booking.</p>}</section>;
}

export function EventReview({ order, token, staff = false, refreshVersion, footerNode = null, draft = null }) {
  const formId = useId();
  const live = useLiveData(signal => optional(api.reviews.get(token, order.id, signal)), [token, order.id, refreshVersion]);
  const [rating, setRating] = useState(draft?.rating || 0), [comment, setComment] = useState(draft?.comment || ''), [ratings, setRatings] = useState({});
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [missing, setMissing] = useState(false);
  const submit = async event => {
    event.preventDefault(); if (busy) return;
    if (!rating) { setMissing(true); return; }
    setBusy(true); setError('');
    try { await api.reviews.submit(token, order.id, { rating, comment: comment.trim(), services: Object.entries(ratings).filter(([, value]) => value > 0).map(([serviceId, value]) => ({ serviceId, rating: value })) }); live.refresh(); }
    catch (err) { setError(err.message); if (err.status === 409) live.refresh(); } finally { setBusy(false); }
  };
  const services = order.pricing?.services || [];
  return <section><ErrorNotice message={live.error || error} onRetry={live.refresh} />{live.busy && !live.data ? <Loading label="Loading event review…" /> : live.data ? <div className="review-result">
    <h3>Your review</h3>
    <div className="review-result-row"><span>Venue</span><StarDisplay value={live.data.rating} /><strong>{ratingWords[live.data.rating]}</strong></div>
    {live.data.services.length > 0 && <details className="review-result-services" open={live.data.services.length <= 6}><summary>{live.data.services.length} service {live.data.services.length === 1 ? 'rating' : 'ratings'}</summary>{live.data.services.map(service => <div className="review-result-row" key={service.serviceId}><span>{service.serviceName}</span><StarDisplay value={service.rating} /><strong>{ratingWords[service.rating]}</strong></div>)}</details>}
    <p className="review-result-comment">{live.data.comment || 'No written comment.'}</p><p className="small muted">Submitted {dateTime(live.data.submittedAt)}</p>
  </div> : !staff && canReview(order) ? <form id={formId} className="review-form" onSubmit={submit} noValidate><h3>How was your event?</h3><p className="small muted">One review per completed event. Venue and service ratings are counted separately.</p><fieldset disabled={busy}>
    <StarRating label="Venue" required value={rating} onChange={value => { setRating(value); setMissing(false); }} />
    {missing && <p className="field-error" role="alert">Choose a venue rating from 1 to 5 stars before submitting.</p>}
    {services.length > 0 && <ServiceRatings defaultOpen={Boolean(draft)} services={services} ratings={ratings} onChange={(id, value) => setRatings(previous => ({ ...previous, [id]: value }))} />}
    <label className="field">Your feedback <span className="optional">Optional</span><textarea maxLength={2000} rows={3} value={comment} placeholder="What went well? What could be better?" onChange={event => setComment(event.target.value)} /></label>
    {(() => { const submitButton = <button className="button primary" type="submit" form={formId} disabled={busy}>{busy ? 'Submitting…' : 'Submit review'}</button>;
      return footerNode ? createPortal(submitButton, footerNode) : <div className="review-actions">{submitButton}</div>; })()}
  </fieldset></form> : !live.error && <p className="notice notice-info">{staff ? 'The client has not submitted a review.' : 'Reviews become available after your paid event has completed.'}</p>}</section>;
}
