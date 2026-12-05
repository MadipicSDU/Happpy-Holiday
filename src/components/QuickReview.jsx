import React, { useEffect, useId, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { StarRating, StarDisplay, ratingWords } from './StarRating';

// Inline review on a completed booking card: pick stars right in the list, optionally add a comment.
// Service ratings stay in the full review form ("Rate services too").
export default function QuickReview({ order, token, onOpenFull }) {
  const [state, setState] = useState({ status: 'loading', review: null });
  const [rating, setRating] = useState(0), [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [justSent, setJustSent] = useState(false);
  const commentId = useId();
  useEffect(() => {
    const abort = new AbortController();
    api.reviews.get(token, order.id, abort.signal)
      .then(review => setState({ status: 'done', review }))
      .catch(err => { if (!abort.signal.aborted) setState({ status: err.status === 404 ? 'none' : 'error', review: null }); });
    return () => abort.abort();
  }, [token, order.id]);

  if (state.status === 'loading' || state.status === 'error') return null;
  if (state.review) return <div className={`quick-review is-done ${justSent ? 'is-new' : ''}`}>
    {justSent && <CheckCircle2 size={16} className="quick-review-ok" aria-hidden="true" />}
    <span className="quick-review-label">{justSent ? 'Thanks! Your rating' : 'Your rating'}</span>
    <StarDisplay value={state.review.rating} size={17} />
    <strong>{ratingWords[state.review.rating]}</strong>
  </div>;

  const submit = async event => {
    event.preventDefault(); if (busy || !rating) return;
    setBusy(true); setError('');
    try { const review = await api.reviews.submit(token, order.id, { rating, comment: comment.trim(), services: [] }); setJustSent(true); setState({ status: 'done', review }); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const reset = () => { setRating(0); setComment(''); setError(''); };
  return <form className={`quick-review ${rating ? 'is-open' : ''}`} onSubmit={submit}>
    <StarRating label="How was your event?" value={rating} onChange={setRating} size={22} />
    {rating > 0 && <div className="quick-review-more">
      <label htmlFor={commentId} className="sr-only">Comment</label>
      <textarea id={commentId} rows={2} maxLength={2000} value={comment} placeholder="Add a comment (optional)" onChange={event => setComment(event.target.value)} disabled={busy} />
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="quick-review-actions">
        <button type="button" className="text-button" onClick={reset} disabled={busy}>Cancel</button>
        {(order.pricing?.services || []).length > 0 && <button type="button" className="button secondary" disabled={busy} onClick={() => onOpenFull({ rating, comment })}>Rate services too</button>}
        <button type="submit" className="button primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit review'}</button>
      </div>
    </div>}
  </form>;
}
