import React, { useId, useState } from 'react';
import { ChevronDown, Search, Star, X } from 'lucide-react';

export const ratingWords = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Five stars that fill up to the pointer on hover and lock in on click.
// Works as a radio group: arrow keys change the value, Delete/Backspace clears an optional rating.
export function StarRating({ label, value, onChange, optional = false, required = false, size = 30, compact = false }) {
  const [hover, setHover] = useState(0);
  const labelId = useId();
  const shown = hover || value;
  const pick = next => onChange(optional && next === value ? 0 : next);
  const onKeyDown = event => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (step) { event.preventDefault(); onChange(Math.min(5, Math.max(optional ? 0 : 1, (value || 0) + step))); }
    else if (optional && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); onChange(0); }
  };
  const stars = <div className="star-rating" role="radiogroup" aria-labelledby={labelId} onMouseLeave={() => setHover(0)} onKeyDown={onKeyDown}>
    {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={value === n}
      aria-label={`${n} ${n === 1 ? 'star' : 'stars'} – ${ratingWords[n]}`}
      tabIndex={(value || 1) === n ? 0 : -1}
      className={`star ${n <= shown ? 'is-on' : ''} ${hover && n <= hover ? 'is-hover' : ''}`}
      onMouseEnter={() => setHover(n)} onFocus={() => setHover(0)} onClick={() => pick(n)}>
      <Star size={size} strokeWidth={1.6} aria-hidden="true" />
    </button>)}
  </div>;
  if (compact) return <div className={`star-line ${value ? 'is-rated' : ''}`}>
    <span id={labelId} className="star-line-label" title={label}>{label}</span>
    {stars}
    <span className={`star-caption ${shown ? '' : 'is-empty'}`}>{shown ? ratingWords[shown] : 'Not rated'}</span>
    <span className="star-clear-slot">{value > 0 && <button type="button" className="star-clear-icon" aria-label={`Clear rating for ${label}`} title="Clear rating" onClick={() => onChange(0)}><X size={16} aria-hidden="true" /></button>}</span>
  </div>;
  return <div className="star-field">
    <div className="star-field-head"><span id={labelId} className="star-field-label">{label}</span>{optional ? <span className="optional">Optional</span> : required && <span className="optional">Required</span>}</div>
    <div className="star-row">
      {stars}
      <span className={`star-caption ${shown ? '' : 'is-empty'}`} aria-live="polite">
        {shown ? ratingWords[shown] : optional ? 'Not rated' : 'Select a rating'}
      </span>
      {value > 0 && !hover && <button type="button" className="star-clear" onClick={() => onChange(0)}><X size={14} aria-hidden="true" />Clear</button>}
    </div>
  </div>;
}

export function StarDisplay({ value, size = 18 }) {
  return <span className="star-display" role="img" aria-label={`${value} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(n => <Star key={n} size={size} strokeWidth={1.6} className={n <= value ? 'is-on' : ''} aria-hidden="true" />)}
  </span>;
}

const PREVIEW = 6;
// Optional per-service ratings: collapsed by default, one line per service, capped with "Show all" + search.
export function ServiceRatings({ services, ratings, onChange, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen), [all, setAll] = useState(false), [query, setQuery] = useState('');
  const rated = services.filter(service => ratings[service.id] > 0).length;
  const q = query.trim().toLowerCase();
  const filtered = q ? services.filter(service => service.name.toLowerCase().includes(q)) : services;
  const visible = all || q ? filtered : filtered.slice(0, PREVIEW);
  const regionId = useId();
  return <div className={`review-services ${open ? 'is-open' : ''}`}>
    <button type="button" className="review-services-toggle" aria-expanded={open} aria-controls={regionId} onClick={() => setOpen(value => !value)}>
      <span><strong>Rate the services</strong> <span className="muted">· optional</span></span>
      <span className="review-services-count">{rated ? `${rated} of ${services.length} rated` : `${services.length} booked`}<ChevronDown size={18} aria-hidden="true" /></span>
    </button>
    {open && <div id={regionId} className="review-services-body">
      {services.length > PREVIEW && <label className="review-services-search"><Search size={16} aria-hidden="true" /><input type="search" value={query} placeholder={`Search ${services.length} services`} aria-label="Search services" onChange={event => setQuery(event.target.value)} /></label>}
      <div className={`review-services-list ${visible.length > PREVIEW ? "is-capped" : ""}`}>
        {visible.map(service => <StarRating key={service.id} compact optional size={20} label={service.name} value={ratings[service.id] || 0} onChange={value => onChange(service.id, value)} />)}
        {q && filtered.length === 0 && <p className="small muted">No service matches “{query}”.</p>}
      </div>
      {!q && filtered.length > PREVIEW && <button type="button" className="review-services-more" onClick={() => setAll(value => !value)}>{all ? 'Show fewer' : `Show all ${filtered.length} services`}</button>}
    </div>}
  </div>;
}
