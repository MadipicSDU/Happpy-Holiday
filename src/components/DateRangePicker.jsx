import React, { useEffect, useId, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

// Calendar-style period picker: presets on the left, two months on the right.
// Click a first day, then a last day; the range is highlighted while hovering. Dates are whole days (inclusive).
const DAY = 86400000;
const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const sameDay = (a, b) => a && b && a.getTime() === b.getTime();
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const fmt = (date, withYear = true) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
export const formatRange = ({ from, to }) => sameDay(from, to) ? fmt(from)
  : from.getFullYear() === to.getFullYear() ? `${fmt(from, false)} – ${fmt(to)}` : `${fmt(from)} – ${fmt(to)}`;

export function presetRanges(today = startOfDay(new Date())) {
  const y = today.getFullYear(), m = today.getMonth(), q = Math.floor(m / 3), h = m < 6 ? 0 : 6;
  const month = (yy, mm) => ({ from: new Date(yy, mm, 1), to: new Date(yy, mm + 1, 0) });
  return [
    ['This month', month(y, m)],
    ['Last month', month(y, m - 1)],
    ['Last 30 days', { from: addDays(today, -29), to: today }],
    ['This quarter', { from: new Date(y, q * 3, 1), to: new Date(y, q * 3 + 3, 0) }],
    ['This half-year', { from: new Date(y, h, 1), to: new Date(y, h + 6, 0) }],
    ['Previous half-year', { from: new Date(y, h - 6, 1), to: new Date(y, h, 0) }],
    ['This year', { from: new Date(y, 0, 1), to: new Date(y, 11, 31) }],
    ['Last year', { from: new Date(y - 1, 0, 1), to: new Date(y - 1, 11, 31) }],
  ];
}

function Month({ year, month, draft, hover, onPick, onHover, maxDays }) {
  const first = new Date(year, month, 1), lead = (first.getDay() + 6) % 7, count = new Date(year, month + 1, 0).getDate();
  const today = startOfDay(new Date());
  const end = draft.to || (draft.from && hover && hover >= draft.from ? hover : null);
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => new Date(year, month, i + 1))];
  return <div className="drp-month">
    <div className="drp-month-name">{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div>
    <div className="drp-grid" role="grid">
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <span key={d} className="drp-dow" aria-hidden="true">{d}</span>)}
      {cells.map((date, i) => {
        if (!date) return <span key={`x${i}`} />;
        const tooFar = draft.from && !draft.to && Math.abs(daysBetween(draft.from, date)) >= maxDays;
        const inRange = draft.from && end && date >= draft.from && date <= end;
        const isStart = sameDay(date, draft.from), isEnd = sameDay(date, end);
        return <button key={i} type="button" disabled={tooFar}
          className={`drp-day${inRange ? ' in-range' : ''}${isStart ? ' is-start' : ''}${isEnd ? ' is-end' : ''}${sameDay(date, today) ? ' is-today' : ''}`}
          aria-pressed={isStart || isEnd} aria-label={date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          onClick={() => onPick(date)} onMouseEnter={() => onHover(date)}>{date.getDate()}</button>;
      })}
    </div>
  </div>;
}

export default function DateRangePicker({ label = 'Reporting period', value, onChange, maxDays = 366 }) {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState(value), [hover, setHover] = useState(null);
  const [view, setView] = useState(() => new Date(value.to.getFullYear(), value.to.getMonth() - 1, 1));
  const root = useRef(null), popId = useId();
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (root.current && !root.current.contains(event.target)) setOpen(false); };
    const key = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); };
  }, [open]);
  const show = () => { setDraft(value); setHover(null); setView(new Date(value.to.getFullYear(), value.to.getMonth() - 1, 1)); setOpen(true); };
  const pick = date => {
    if (!draft.from || draft.to) { setDraft({ from: date, to: null }); return; }
    setDraft(date < draft.from ? { from: date, to: draft.from } : { from: draft.from, to: date });
  };
  const apply = range => { onChange(range); setOpen(false); };
  const presets = presetRanges();
  const active = presets.find(([, r]) => sameDay(r.from, value.from) && sameDay(r.to, value.to))?.[0];
  const second = new Date(view.getFullYear(), view.getMonth() + 1, 1);
  return <div className="drp" ref={root}>
    <span className="drp-label">{label}</span>
    <button type="button" className="drp-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={popId} onClick={() => open ? setOpen(false) : show()}>
      <CalendarDays size={17} aria-hidden="true" /><span>{formatRange(value)}</span>{active && <span className="drp-chip">{active}</span>}
    </button>
    {open && <div className="drp-pop" id={popId} role="dialog" aria-label="Choose a period">
      <ul className="drp-presets">{presets.map(([name, range]) => <li key={name}><button type="button" className={name === active ? 'selected' : ''} onClick={() => apply(range)}>{name}</button></li>)}</ul>
      <div className="drp-main">
        <div className="drp-nav">
          <button type="button" className="icon-button" aria-label="Previous month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}><ChevronLeft size={18} /></button>
          <button type="button" className="icon-button" aria-label="Next month" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}><ChevronRight size={18} /></button>
        </div>
        <div className="drp-months" onMouseLeave={() => setHover(null)}>
          {[view, second].map(m => <Month key={m.toISOString()} year={m.getFullYear()} month={m.getMonth()} draft={draft} hover={hover} onPick={pick} onHover={setHover} maxDays={maxDays} />)}
        </div>
        <div className="drp-foot">
          <span className="small muted" aria-live="polite">{!draft.from ? 'Pick the first day' : !draft.to ? `From ${fmt(draft.from)} — now pick the last day` : `${formatRange(draft)} · ${daysBetween(draft.from, draft.to) + 1} days`}</span>
          <div className="drp-actions"><button type="button" className="button secondary small-button" onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="button primary small-button" disabled={!draft.from || !draft.to} onClick={() => apply(draft)}>Apply</button></div>
        </div>
      </div>
    </div>}
  </div>;
}
