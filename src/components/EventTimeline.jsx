import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, Circle, Clock, MapPin, Printer, Send, Sparkles } from 'lucide-react';
import { day, time, timeRange, durationText } from '../utils';

const MINUTE = 60000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const ms = value => new Date(value).getTime();
const localDayKey = value => { const d = new Date(value); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

function useNow(intervalMs = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(id); }, [intervalMs]);
  return now;
}

function countdown(start, end, now) {
  if (now >= end) return { tone: 'done', label: 'Event ended' };
  if (now >= start) return { tone: 'live', label: 'Happening now' };
  const left = start - now;
  if (left < HOUR) return { tone: 'soon', label: `Starts in ${Math.max(1, Math.round(left / MINUTE))} min` };
  if (left < DAY) return { tone: 'soon', label: `Starts in ${Math.round(left / HOUR)} h` };
  const days = Math.round(left / DAY);
  return { tone: 'upcoming', label: `Starts in ${days} ${days === 1 ? 'day' : 'days'}` };
}

// Staff progress wins over the clock: a task marked done early shows Done, one still being worked on after its slot shows In progress.
const phase = (activity, now) => activity.progress === 'completed' ? 'done' : activity.progress === 'in-progress' ? 'live'
  : now >= ms(activity.endsAt) ? 'done' : now >= ms(activity.startsAt) ? 'live' : 'upcoming';
const phaseLabel = { done: 'Done', live: 'In progress', upcoming: 'Upcoming' };

// .ics so the client can drop the whole plan into Apple/Google/Outlook calendar.
function downloadIcs(schedule) {
  const stamp = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = text => String(text || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const event = (uid, start, end, summary, description) => ['BEGIN:VEVENT', `UID:${uid}@happyholiday`, `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(summary)}`, `LOCATION:${esc(`${schedule.venue}, ${schedule.address}`)}`,
    description ? `DESCRIPTION:${esc(description)}` : null, 'END:VEVENT'].filter(Boolean).join('\r\n');
  const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Happy Holiday//Event schedule//EN', 'CALSCALE:GREGORIAN',
    event(`${schedule.id}-rental`, schedule.startsAt, schedule.endsAt, `${schedule.venue} — your event`, `Booking ${schedule.id}, revision ${schedule.revision}`),
    ...schedule.activities.map(a => event(a.id, a.startsAt, a.endsAt, a.activity, a.serviceName && a.serviceName !== a.activity ? a.serviceName : '')),
    'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: `happy-holiday-${schedule.id.slice(-6).toLowerCase()}.ics` });
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function EventTimeline({ schedule }) {
  const now = useNow();
  const start = ms(schedule.startsAt), end = ms(schedule.endsAt), span = Math.max(end - start, 1);
  const status = countdown(start, end, now);
  const briefed = schedule.state === 'dispatched';
  const activities = schedule.activities;
  const days = useMemo(() => {
    const groups = new Map();
    activities.forEach(a => { const key = localDayKey(a.startsAt); if (!groups.has(key)) groups.set(key, { key, date: a.startsAt, items: [] }); groups.get(key).items.push(a); });
    return [...groups.values()];
  }, [activities]);
  const pos = value => Math.min(100, Math.max(0, (ms(value) - start) / span * 100));
  const doneCount = activities.filter(a => phase(a, now) === 'done').length;
  const nextUp = activities.find(a => phase(a, now) !== 'done');
  const allDone = activities.length > 0 && doneCount === activities.length;

  return <div className="timeline">
    <header className={`timeline-hero is-${status.tone}`}>
      <div className="timeline-hero-top">
        <span className={`timeline-pill is-${status.tone}`}>{status.tone === 'live' ? <span className="live-dot" aria-hidden="true" /> : <Clock size={14} aria-hidden="true" />}{status.label}</span>
        <span className="timeline-plan-state">{briefed ? <><Send size={14} aria-hidden="true" />Team briefed</> : <><CheckCircle2 size={14} aria-hidden="true" />Plan finalized</>}</span>
      </div>
      <h3>Your event day</h3>
      <p className="timeline-hero-when">{day(schedule.startsAt)} · {timeRange(schedule)}</p>
      <p className="timeline-hero-where"><MapPin size={15} aria-hidden="true" />{schedule.venue} · {schedule.address}</p>
      <dl className="timeline-stats">
        <div><dt>Duration</dt><dd>{durationText(schedule)}</dd></div>
        <div><dt>Activities</dt><dd>{activities.length}</dd></div>
        <div><dt>Progress</dt><dd>{doneCount === 0 && (status.tone === 'upcoming' || status.tone === 'soon') ? 'Not started' : `${doneCount} of ${activities.length} done`}</dd></div>
      </dl>
      <div className="timeline-actions no-print">
        <button type="button" className="button primary small-button" onClick={() => downloadIcs(schedule)}><CalendarPlus size={16} />Add to calendar</button>
        <button type="button" className="button secondary small-button" onClick={() => window.print()}><Printer size={16} />Print / save PDF</button>
      </div>
    </header>

    <section className="timeline-overview" aria-label="Rental window overview">
      <div className="timeline-track">
        {activities.map(a => <span key={a.id} className={`timeline-block is-${phase(a, now)}`} style={{ left: `${pos(a.startsAt)}%`, width: `${Math.max(pos(a.endsAt) - pos(a.startsAt), 1.5)}%` }} title={`${a.activity} · ${timeRange(a)}`} />)}
        {now > start && now < end && <span className="timeline-now" style={{ left: `${pos(now)}%` }}><span>Now</span></span>}
      </div>
      <div className="timeline-track-labels"><span>{day(schedule.startsAt)}, {time(schedule.startsAt)}</span><span>{day(schedule.endsAt)}, {time(schedule.endsAt)}</span></div>
    </section>

    {allDone && status.tone !== 'done' && <p className="timeline-next is-done"><CheckCircle2 size={15} aria-hidden="true" /><span>All activities are done — the team has finished.</span></p>}
    {nextUp && status.tone !== 'done' && <p className="timeline-next"><Sparkles size={15} aria-hidden="true" /><span>{phase(nextUp, now) === 'live' ? 'Happening now' : now > start ? 'Next up' : 'First up'}: <strong>{nextUp.activity}</strong> at {time(nextUp.startsAt)}</span></p>}

    <ol className="timeline-days">
      {days.map(group => <li key={group.key} className="timeline-day">
        <h4 className="timeline-day-head">{day(group.date)}<span>{group.items.length} {group.items.length === 1 ? 'activity' : 'activities'}</span></h4>
        <ol className="timeline-list">
          {group.items.map(a => { const p = phase(a, now); const tag = !a.serviceName ? 'Venue' : a.serviceName === a.activity ? 'Booked service' : a.serviceName;
            return <li key={a.id} className={`timeline-item is-${p}`}>
              <div className="timeline-time"><strong>{time(a.startsAt)}</strong><span>{localDayKey(a.startsAt) === localDayKey(a.endsAt) ? time(a.endsAt) : `${day(a.endsAt)}, ${time(a.endsAt)}`}</span></div>
              <div className="timeline-rail" aria-hidden="true">{p === 'done' ? <CheckCircle2 size={18} /> : <Circle size={14} />}</div>
              <article className="timeline-card">
                <div className="timeline-card-top"><strong>{a.activity}</strong><span className={`timeline-phase is-${p}`}>{p === 'live' && <span className="live-dot" aria-hidden="true" />}{phaseLabel[p]}</span></div>
                <div className="timeline-card-meta"><span className={`timeline-tag ${a.serviceName ? '' : 'is-venue'}`}>{tag}</span><span><Clock size={13} aria-hidden="true" />{durationText(a)}</span></div>
              </article>
            </li>; })}
        </ol>
      </li>)}
    </ol>

    <footer className="timeline-foot">Revision {schedule.revision} · Finalized {day(schedule.finalizedAt)}, {time(schedule.finalizedAt)}. If anything changes, your manager will publish a new revision and this page updates automatically.</footer>
  </div>;
}
