import React, { useEffect, useState } from 'react';
import { Search, MessageSquare, X } from 'lucide-react';
import Modal from './Modal';
import { StarDisplay, ratingWords } from './StarRating';
import useLiveData from '../useLiveData';
import { api } from '../services/api';
import { ErrorNotice, Loading, EmptyState } from './UI';
import { day, dateTime, shortRef } from '../utils';

const PAGE = 10;
const SORTS = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['highest', 'Highest rating'], ['lowest', 'Lowest rating'], ['event', 'Most recent event']];

function Highlight({ text, term }) {
  if (!term || !text) return text || null;
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + term.length)}</mark><Highlight text={text.slice(i + term.length)} term={term} /></>;
}

// Story 19.2: every review the manager/admin may see, one after another, with search, star filter, venue/service filters and sorting.
export default function ReviewsExplorer({ isOpen, onClose, token, venues = [], services = [], initial = {} }) {
  const [input, setInput] = useState(''), [q, setQ] = useState('');
  const [rating, setRating] = useState(null), [premiseId, setPremiseId] = useState(''), [serviceId, setServiceId] = useState('');
  const [withComment, setWithComment] = useState(false), [sort, setSort] = useState('newest'), [page, setPage] = useState(1);
  useEffect(() => { if (!isOpen) return; setInput(''); setQ(''); setRating(initial.rating || null); setPremiseId(initial.premiseId || ''); setServiceId(initial.serviceId || ''); setWithComment(false); setSort('newest'); setPage(1); }, [isOpen, initial.premiseId, initial.serviceId, initial.rating]);
  useEffect(() => { const t = setTimeout(() => { setQ(input.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [input]);
  const params = { page, pageSize: PAGE, sort, ...(q && { q }), ...(rating && { rating }), ...(premiseId && { premiseId }), ...(serviceId && { serviceId }), ...(withComment && { withComment: true }) };
  const live = useLiveData(signal => isOpen ? api.reviews.feedback(token, params, signal) : Promise.resolve(null), [isOpen, token, JSON.stringify(params)], 60000);
  const data = live.data;
  const allCount = data ? data.stars.reduce((sum, s) => sum + s.count, 0) : 0;
  const starCount = n => data?.stars.find(s => s.rating === n)?.count || 0;
  const filtered = q || rating || premiseId || serviceId || withComment;
  const clear = () => { setInput(''); setQ(''); setRating(null); setPremiseId(''); setServiceId(''); setWithComment(false); setPage(1); };
  const set = setter => value => { setter(value); setPage(1); };
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const venueName = id => venues.find(v => v.id === id)?.name, serviceName = id => services.find(s => s.id === id)?.name;

  return <Modal isOpen={isOpen} onClose={onClose} wide title="Client reviews" subtitle={data ? `${allCount} ${allCount === 1 ? 'review' : 'reviews'}${filtered ? (allCount === 1 ? ' matches the filters' : ' match the filters') : ''} · average ${Number(data.average || 0).toFixed(1)} / 5` : 'Loading…'}>
    <div className="rx">
      <div className="rx-toolbar">
        <label className="rx-search"><Search size={16} aria-hidden="true" /><input type="search" value={input} onChange={e => setInput(e.target.value)} placeholder="Search comments, venues, services or order number" aria-label="Search reviews" maxLength={100} /></label>
        <label className="rx-field"><span>Venue</span><select value={premiseId} onChange={e => set(setPremiseId)(e.target.value)}><option value="">All venues</option>{venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <label className="rx-field"><span>Service</span><select value={serviceId} onChange={e => set(setServiceId)(e.target.value)}><option value="">All services</option>{services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="rx-field"><span>Sort by</span><select value={sort} onChange={e => set(setSort)(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <div className="rx-filters">
        <div className="rx-stars" role="group" aria-label="Filter by venue rating">
          <button type="button" className={!rating ? 'selected' : ''} aria-pressed={!rating} onClick={() => set(setRating)(null)}>All<span>{allCount}</span></button>
          {[5, 4, 3, 2, 1].map(n => <button key={n} type="button" className={rating === n ? 'selected' : ''} aria-pressed={rating === n} disabled={!starCount(n) && rating !== n} onClick={() => set(setRating)(rating === n ? null : n)} aria-label={`${n} stars, ${starCount(n)} reviews`}>{n}★<span>{starCount(n)}</span></button>)}
        </div>
        <label className="rx-check"><input type="checkbox" checked={withComment} onChange={e => set(setWithComment)(e.target.checked)} /><MessageSquare size={15} aria-hidden="true" />With a written comment</label>
        {filtered && <button type="button" className="text-button rx-clear" onClick={clear}><X size={14} aria-hidden="true" />Clear filters</button>}
      </div>
      {(premiseId || serviceId) && <p className="small muted rx-scope">Showing reviews for {premiseId ? <strong>{venueName(premiseId) || 'this venue'}</strong> : null}{premiseId && serviceId ? ' with ' : ''}{serviceId ? <strong>{serviceName(serviceId) || 'this service'}</strong> : null}.</p>}

      <ErrorNotice message={live.error} onRetry={live.refresh} />
      {live.busy && !data ? <Loading label="Loading reviews…" /> : data && <>
        {data.items.length === 0 ? <EmptyState title={filtered ? 'No reviews match' : 'No reviews yet'} description={filtered ? 'Try another search or clear the filters.' : 'Reviews appear after clients rate completed events.'} />
          : <ol className={`rx-list ${live.busy ? 'is-loading' : ''}`}>{data.items.map((review, i) => <li key={review.id} className="rx-card">
            <div className="rx-card-top">
              <span className="rx-index">#{(page - 1) * PAGE + i + 1}</span>
              <StarDisplay value={review.rating} size={17} /><strong>{ratingWords[review.rating]}</strong>
              <span className="rx-meta"><Highlight text={review.venue} term={q} /> · event {day(review.eventDate)}</span>
            </div>
            <p className={`rx-comment ${review.comment ? '' : 'is-empty'}`}>{review.comment ? <Highlight text={review.comment} term={q} /> : 'No written comment.'}</p>
            {review.services.length > 0 && <ul className="rx-services">{review.services.map(s => <li key={s.serviceId} className={serviceId === s.serviceId ? 'is-match' : ''}><Highlight text={s.serviceName} term={q} /><StarDisplay value={s.rating} size={13} /></li>)}</ul>}
            <p className="rx-foot">Submitted {dateTime(review.submittedAt)} · Order <Highlight text={shortRef(review.orderId)} term={q} /></p>
          </li>)}</ol>}
        {data.total > PAGE && <div className="rx-pager"><span className="small muted">Showing {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, data.total)} of {data.total}</span>
          <div><button type="button" className="button secondary small-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span className="small">Page {page} of {pages}</span><button type="button" className="button secondary small-button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div></div>}
      </>}
    </div>
  </Modal>;
}
