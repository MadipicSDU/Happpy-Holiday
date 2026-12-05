import React, { useEffect, useMemo, useRef, useState } from 'react';

// Story 18.1 — busy-period analysis.
// 1) Occupancy heatmap: weekday × time of day, value = reserved venue-hours in that slot (where the busy periods are).
// 2) Trend: reserved hours (or bookings) per day / week / month across the chosen period, peak annotated.
const DAY = 86400000, HOUR = 3600000;
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const mondayOf = d => { const x = startOfDay(d); return new Date(x.getFullYear(), x.getMonth(), x.getDate() - ((x.getDay() + 6) % 7)); };
const fmt = (d, o) => d.toLocaleDateString('en-GB', o);
const nf = v => Number(v).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const SLOT = 2, SLOTS = 24 / SLOT; // two-hour columns
const slotName = i => `${String(i * SLOT).padStart(2, '0')}:00–${String((i + 1) * SLOT % 24).padStart(2, '0')}:00`;
// single-hue sequential ramp (light → dark), zero stays neutral
const RAMP = ['#e4efe8', '#c2dccb', '#95c0a5', '#62997a', '#3b7457', '#1f4b37'];

function useWidth() {
  const ref = useRef(null), [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(ref.current); return () => ro.disconnect();
  }, []);
  return [ref, width];
}

function buckets(range) {
  const from = startOfDay(range.from), to = startOfDay(range.to), span = Math.round((to - from) / DAY) + 1, list = [];
  if (span <= 31) {
    for (let d = from; d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1))
      list.push({ start: d, end: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), tick: fmt(d, { day: 'numeric', month: 'short' }), long: fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }) });
    return { unit: 'day', list };
  }
  if (span <= 120) {
    for (let d = mondayOf(from); d <= to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7))
      list.push({ start: d, end: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7), tick: fmt(d, { day: 'numeric', month: 'short' }), long: `Week of ${fmt(d, { day: 'numeric', month: 'short' })}` });
    return { unit: 'week', list };
  }
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1))
    list.push({ start: d, end: new Date(d.getFullYear(), d.getMonth() + 1, 1), tick: fmt(d, { month: 'short' }), long: fmt(d, { month: 'long', year: 'numeric' }) });
  return { unit: 'month', list };
}

const niceMax = v => { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };

function Heatmap({ grid, max }) {
  const [tip, setTip] = useState(null);
  const level = v => v <= 0 ? -1 : Math.min(RAMP.length - 1, Math.floor(v / max * RAMP.length - 1e-9));
  const show = (e, r, c, cell) => setTip({ r, c, cell, x: e.currentTarget.offsetLeft + e.currentTarget.offsetWidth / 2, y: e.currentTarget.offsetTop });
  return <div className="hm" onMouseLeave={() => setTip(null)}>
    <div className="hm-grid" role="table" aria-label="Reserved venue-hours by weekday and time of day">
      <span className="hm-corner" />
      {Array.from({ length: SLOTS }, (_, i) => <span key={i} className="hm-col" role="columnheader">{String(i * SLOT).padStart(2, '0')}:00</span>)}
      {grid.map((row, r) => <React.Fragment key={r}>
        <span className="hm-row" role="rowheader">{WEEKDAYS[r]}</span>
        {row.map((cell, c) => { const l = level(cell.hours);
          return <span key={c} role="cell" tabIndex={0} className={`hm-cell ${l < 0 ? 'is-zero' : ''}`} style={l >= 0 ? { background: RAMP[l] } : undefined}
            aria-label={`${WEEKDAY_NAMES[r]} ${slotName(c)}: ${nf(cell.hours)} venue-hours, ${cell.bookings} bookings`}
            onMouseEnter={e => show(e, r, c, cell)} onFocus={e => show(e, r, c, cell)} onBlur={() => setTip(null)} />; })}
      </React.Fragment>)}
    </div>
    {tip && <div className="chart-tip" style={{ left: tip.x, top: tip.y }}><strong>{WEEKDAY_NAMES[tip.r]}, {slotName(tip.c)}</strong><span>{nf(tip.cell.hours)} venue-hours · {tip.cell.bookings} {tip.cell.bookings === 1 ? 'booking' : 'bookings'}</span></div>}
    <div className="hm-legend" aria-hidden="true"><span>Less</span><i className="is-zero" />{RAMP.map(c => <i key={c} style={{ background: c }} />)}<span>More</span><span className="hm-legend-max">darkest = {nf(max)} venue-hours in a slot</span></div>
  </div>;
}

function Trend({ series, metric, unit }) {
  const [ref, width] = useWidth(), [hover, setHover] = useState(null);
  const H = 220, M = { t: 26, r: 16, b: 28, l: 48 };
  const w = Math.max(width - M.l - M.r, 10), h = H - M.t - M.b;
  const values = series.map(s => s[metric]), step = niceMax(Math.max(...values, 0) / 5), top = Math.max(step, Math.ceil(Math.max(...values, 0) / step) * step);
  const x = i => M.l + (series.length === 1 ? w / 2 : i / (series.length - 1) * w), y = v => M.t + h - v / top * h;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const line = series.map((s, i) => `${i ? 'L' : 'M'}${x(i)},${y(s[metric])}`).join('');
  const area = `${line}L${x(series.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const peak = values.indexOf(Math.max(...values));
  const every = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(w / 70))));
  const label = v => metric === 'hours' ? `${nf(v)} h` : `${nf(v)}`;
  const pick = e => { const box = e.currentTarget.getBoundingClientRect(), px = e.clientX - box.left - M.l; setHover(Math.max(0, Math.min(series.length - 1, Math.round(px / (w || 1) * (series.length - 1))))); };
  return <div className="trend" ref={ref}>
    {width > 0 && <svg width={width} height={H} role="img" aria-label={`Reserved ${metric === 'hours' ? 'hours' : 'bookings'} per ${unit}; peak ${series[peak]?.long}`} onMouseMove={pick} onMouseLeave={() => setHover(null)}>
      {ticks.map(t => <g key={t}><line x1={M.l} x2={M.l + w} y1={y(t)} y2={y(t)} className={t ? 'trend-grid' : 'trend-base'} /><text x={M.l - 8} y={y(t)} className="trend-axis" textAnchor="end" dominantBaseline="middle">{label(t)}</text></g>)}
      {series.map((s, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 8} className="trend-axis" textAnchor="middle">{s.tick}</text>)}
      <path d={area} className="trend-area" /><path d={line} className="trend-line" />
      {values[peak] > 0 && <g><circle cx={x(peak)} cy={y(values[peak])} r={4.5} className="trend-peak" /><text x={Math.min(Math.max(x(peak), M.l + 40), M.l + w - 40)} y={y(values[peak]) - 11} className="trend-peak-label" textAnchor="middle">Peak · {label(values[peak])}</text></g>}
      {hover !== null && <g><line x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + h} className="trend-cross" /><circle cx={x(hover)} cy={y(values[hover])} r={4} className="trend-dot" /></g>}
    </svg>}
    {hover !== null && <div className="chart-tip" style={{ left: Math.min(Math.max(x(hover), 110), width - 110), top: y(values[hover]) - 6 }}><strong>{series[hover].long}</strong><span>{series[hover].bookings} {series[hover].bookings === 1 ? 'booking' : 'bookings'} · {nf(series[hover].hours)} reserved hours</span></div>}
  </div>;
}

export default function BusyPeriods({ orders = [], range, venues = [] }) {
  const [metric, setMetric] = useState('hours');
  const data = useMemo(() => {
    const from = startOfDay(range.from), to = new Date(startOfDay(range.to).getTime() + DAY);
    const booked = orders.filter(o => !['cancelled', 'expired'].includes(o.status) && new Date(o.startsAt) < to && new Date(o.endsAt) > from);
    const grid = WEEKDAYS.map(() => Array.from({ length: SLOTS }, () => ({ hours: 0, bookings: 0 })));
    for (const o of booked) {
      const s = Math.max(new Date(o.startsAt).getTime(), from.getTime()), e = Math.min(new Date(o.endsAt).getTime(), to.getTime()), seen = new Set();
      for (let t = s; t < e;) {
        const d = new Date(t), next = Math.min(e, new Date(d.getFullYear(), d.getMonth(), d.getDate(), (Math.floor(d.getHours() / SLOT) + 1) * SLOT).getTime());
        const r = (d.getDay() + 6) % 7, c = Math.floor(d.getHours() / SLOT), cell = grid[r][c];
        cell.hours += (next - t) / HOUR; if (!seen.has(`${r}-${c}`)) { seen.add(`${r}-${c}`); cell.bookings += 1; }
        t = next;
      }
    }
    const { unit, list } = buckets(range);
    const starting = booked.filter(o => new Date(o.startsAt) >= from);
    const series = list.map(b => { const inside = starting.filter(o => new Date(o.startsAt) >= b.start && new Date(o.startsAt) < b.end);
      return { ...b, bookings: inside.length, hours: inside.reduce((sum, o) => sum + Math.max(0, new Date(o.endsAt) - new Date(o.startsAt)) / HOUR, 0) }; });
    const cells = grid.flatMap((row, r) => row.map((cell, c) => ({ ...cell, r, c })));
    const max = Math.max(...cells.map(c => c.hours), 0);
    const day = WEEKDAYS.map((_, r) => grid[r].reduce((sum, c) => sum + c.hours, 0));
    const slot = Array.from({ length: SLOTS }, (_, c) => grid.reduce((sum, row) => sum + row[c].hours, 0));
    return { unit, series, grid, max, total: starting.length, hot: [...cells].sort((a, b) => b.hours - a.hours)[0], day, slot };
  }, [orders, range]);

  const peak = [...data.series].sort((a, b) => b[metric] - a[metric])[0];
  const empty = data.series.filter(s => s.bookings === 0).length;
  const topDay = data.day.indexOf(Math.max(...data.day)), topSlot = data.slot.indexOf(Math.max(...data.slot));
  const ranked = [...venues].filter(v => v.availableHours > 0).sort((a, b) => b.utilization - a.utilization);
  const pct = v => `${(v * 100).toLocaleString('en-GB', { maximumFractionDigits: 2 })}%`;
  const val = s => metric === 'hours' ? `${nf(s.hours)} reserved hours` : `${s.bookings} ${s.bookings === 1 ? 'booking' : 'bookings'}`;

  return <section className="busy panel" aria-labelledby="busy-title">
    <header className="busy-head">
      <div><h2 id="busy-title">Busy periods</h2><p className="busy-note">When venues are reserved in the selected period. Darker means busier.</p></div>
    </header>
    {data.max === 0 ? <p className="notice notice-info">No bookings in this period. Choose a wider period above.</p> : <>
      <dl className="busy-kpis">
        <div><dt>Peak {data.unit}</dt><dd>{peak.long}</dd><span>{val(peak)}</span></div>
        <div><dt>Busiest time slot</dt><dd>{WEEKDAY_NAMES[data.hot.r]}, {slotName(data.hot.c)}</dd><span>{nf(data.hot.hours)} venue-hours</span></div>
        <div><dt>Busiest weekday</dt><dd>{WEEKDAY_NAMES[topDay]}</dd><span>{nf(data.day[topDay])} venue-hours in total</span></div>
        <div><dt>Idle {data.unit}s</dt><dd>{empty} of {data.series.length}</dd><span>no bookings started</span></div>
      </dl>

      <div className="busy-block">
        <div className="busy-block-head"><div><h3>Occupancy by weekday and time of day</h3><span>Reserved venue-hours in 2-hour slots, local time</span></div></div>
        <Heatmap grid={data.grid} max={data.max} />
      </div>

      <div className="busy-block">
        <div className="busy-block-head"><div><h3>Demand over the period</h3><span>Per {data.unit}, by booking start date</span></div>
          <div className="segmented busy-toggle" role="group" aria-label="Measure">{[['hours', 'Reserved hours'], ['bookings', 'Bookings']].map(([key, label]) =>
            <button key={key} type="button" aria-pressed={metric === key} className={metric === key ? 'selected' : ''} onClick={() => setMetric(key)}>{label}</button>)}</div></div>
        <Trend series={data.series} metric={metric} unit={data.unit} />
      </div>

      <p className="busy-summary"><strong>Summary.</strong> Demand peaks in {peak.long} ({val(peak)}). The busiest slot is {WEEKDAY_NAMES[data.hot.r]}, {slotName(data.hot.c)}; over a whole day, {WEEKDAY_NAMES[topDay]} is the busiest, and {slotName(topSlot)} is the busiest time of day across the week.
        {empty > 0 && ` ${empty} ${data.unit}${empty === 1 ? '' : 's'} had no bookings — candidates for promotions.`}
        {ranked.length > 1 && ` Highest utilization: ${ranked[0].name} (${pct(ranked[0].utilization)}); lowest: ${ranked[ranked.length - 1].name} (${pct(ranked[ranked.length - 1].utilization)}).`}</p>
      <p className="busy-foot">Excludes cancelled and expired bookings. The heatmap spreads each booking over the hours it occupies.</p>
    </>}
  </section>;
}
