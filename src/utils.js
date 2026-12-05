const moneyFormat = new Intl.NumberFormat('en-KZ', { style: 'currency', currency: 'KZT', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
export const money = value => moneyFormat.format(Number(value) || 0);
export const dateTime = value => value && Number.isFinite(new Date(value).getTime())
  ? dateTimeFormat.format(new Date(value)) : 'Date unavailable';
export const period = order => `${dateTime(order.startsAt)} – ${dateTime(order.endsAt)}`;
export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const localInput = date => {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
export function bookingPayload(venue, startsAt, endsAt, guests, quantities) {
  const start = new Date(startsAt), end = new Date(endsAt);
  if (!startsAt || !endsAt || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) throw new Error('Choose both a start and an end date and time.');
  if (start <= new Date()) throw new Error('Choose a start time in the future.');
  if (end <= start) throw new Error('The end time must be after the start time.');
  if (end - start > 365 * 86400000) throw new Error('A rental period cannot exceed 365 days.');
  if (!Number.isInteger(Number(guests)) || Number(guests) < 1 || Number(guests) > venue.capacity) throw new Error(`Enter between 1 and ${venue.capacity} guests.`);
  const selections = Object.entries(quantities);
  if (selections.length > 100) throw new Error('Choose no more than 100 services for one booking.');
  const services = selections.map(([serviceId, quantity]) => {
    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1 || Number(quantity) > 100000) throw new Error('Service quantities must be whole numbers between 1 and 100,000.');
    return { serviceId, quantity: Number(quantity) };
  });
  return { premiseId: venue.id, startsAt: start.toISOString(), endsAt: end.toISOString(), guests: Number(guests), services };
}
export const statusNames = { pending: 'Pending review', 'awaiting-payment': 'Awaiting payment', confirmed: 'Confirmed', 'change-requested': 'Change requested', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired' };
// One order lifecycle shown everywhere (manager list, order page, client portal):
// Pending review → Awaiting payment → Confirmed (paid) → Schedule draft → Schedule finalized → Staff notified → Completed.
// A change request waiting for the manager overrides the stage; an approved change with a price difference returns to
// "Awaiting extra payment" and, once paid, back to Confirmed with "Needs rescheduling" until the plan is sent again.
// Each side sees the status from its own point of view, in 1–2 words (names follow Tagvenue, WooCommerce Bookings,
// Shopify and Airbnb). What to do next is shown separately (Next step / Staff columns), not inside the status.
// stage (orderStage or raw order status) → status key shown to each side; the key also picks the badge colour.
// Stages after payment: planning → finalized (client: "Schedule ready") → sent to staff → every brief confirmed ("Ready to start")
// → in progress → completed. If someone declines a brief, the team sees "Staff declined" until the plan is changed.
const teamStatus = {
  'change-requested': 'change-review', finalizing: 'planning', finalized: 'finalized', 'needs-rescheduling': 'planning',
  dispatched: 'scheduled', ready: 'ready', 'staff-declined': 'needs-staff', executed: 'completed',
};
const clientStatus = {
  'change-requested': 'change-review', 'awaiting-difference': 'awaiting-payment', finalizing: 'confirmed', finalized: 'schedule-ready',
  'needs-rescheduling': 'confirmed', dispatched: 'schedule-ready', ready: 'ready', 'staff-declined': 'schedule-ready', executed: 'completed',
};
export const teamStatusNames = {
  pending: 'New request', 'change-review': 'Change request', 'awaiting-payment': 'Unpaid', 'awaiting-difference': 'Partially paid',
  confirmed: 'Paid', 'confirmed-unpaid': 'Confirmed', planning: 'Planning', finalized: 'Finalized', scheduled: 'Sent to staff', ready: 'Ready to start', 'needs-staff': 'Staff declined', 'in-execution': 'In progress', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired',
  'refund-pending': 'Refund due', 'fee-due': 'Fee unpaid', refunded: 'Refunded',
};
export const clientStatusNames = {
  pending: 'Requested', 'change-review': 'Change requested', 'awaiting-payment': 'Payment due', confirmed: 'Confirmed', 'schedule-ready': 'Schedule ready', ready: 'Ready to start',
  'in-execution': 'In progress', completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired',
  'refund-pending': 'Refund pending', 'fee-due': 'Fee due', refunded: 'Refunded',
};
export function statusView(stage, view = 'client') {
  const key = (view === 'team' ? teamStatus : clientStatus)[stage] || stage;
  return { key, label: (view === 'team' ? teamStatusNames : clientStatusNames)[key] || statusNames[key] || key };
}
export function orderStatusView(order, view = 'client') {
  const result = statusView(orderStage(order), view);
  // Older confirmed bookings may have no recorded payment: do not call them "Paid".
  if (view === 'team' && result.key === 'confirmed' && !(Number(order?.paidAmount) > 0)) return { key: 'confirmed-unpaid', label: teamStatusNames['confirmed-unpaid'] };
  return result;
}
export function orderStage(order) {
  if (!order) return 'pending';
  // After a cancellation, money may still be owed either way until the statement is settled.
  if (order.status === 'cancelled' && order.settlement) {
    const { status, refundAmount } = order.settlement;
    if (status === 'refund-pending') return 'refund-pending';
    if (status === 'payment-due') return 'fee-due';
    if (Number(refundAmount) > 0) return 'refunded';
  }
  if (!activeOrder(order)) return order.status;
  if (order.pendingChangeId) return 'change-review';
  if (order.status === 'awaiting-payment') return Number(order.paidAmount) > 0 ? 'awaiting-difference' : 'awaiting-payment';
  if (order.status !== 'confirmed') return order.status;
  const staff = order.staff;
  switch (order.executionState) {
    case 'draft': return 'finalizing';
    case 'finalized': return 'finalized';
    case 'needs-rescheduling': return 'needs-rescheduling';
    case 'dispatched':
      if (staff?.declined) return 'staff-declined';
      if (staff?.total && staff.completed === staff.total) return 'executed';
      if (staff?.inProgress || staff?.completed) return 'in-execution';
      return staff?.total && !staff.sent ? 'ready' : 'dispatched';
    default: return 'confirmed';
  }
}
// Staff column: what the people assigned to the event have done with their briefs.
export function staffSummary(order) {
  const staff = order.staff;
  if (order.status === 'cancelled') return { tone: 'muted', label: 'Withdrawn', detail: '' };
  if (order.status === 'expired') return { tone: 'muted', label: 'No staff assigned', detail: '' };
  if (!staff?.total) {
    if (order.status !== 'confirmed') return { tone: 'muted', label: 'Not needed yet', detail: 'Opens after payment' };
    return order.executionState === 'finalized' ? { tone: 'warn', label: 'Ready to send', detail: 'Schedule finalized' }
      : order.executionState === 'draft' ? { tone: 'warn', label: 'Not sent', detail: 'Schedule is a draft' }
      : order.executionState === 'needs-rescheduling' ? { tone: 'warn', label: 'Not sent', detail: 'Booking changed · plan again' }
      : { tone: 'warn', label: 'Not planned', detail: 'Create the schedule' };
  }
  const people = `${staff.total} ${staff.total === 1 ? 'brief' : 'briefs'}`;
  if (staff.declined) return { tone: 'warn', label: `${staff.declined} declined`, detail: 'Reassign with Change plan' };
  if (staff.completed === staff.total) return { tone: 'ok', label: 'All completed', detail: people };
  if (staff.inProgress) return { tone: 'info', label: `${staff.inProgress} in progress`, detail: `${staff.completed}/${staff.total} completed` };
  const confirmed = staff.acknowledged + staff.completed;
  if (staff.sent) return { tone: 'warn', label: `${confirmed}/${staff.total} acknowledged`, detail: `${staff.sent} waiting for staff` };
  return { tone: 'ok', label: 'All acknowledged', detail: people };
}
export const cancellable = order => ['pending', 'awaiting-payment', 'confirmed'].includes(order.status)
  && (!order.startsAt || new Date(order.startsAt) > new Date());
export const activeOrder = order => !['completed', 'cancelled', 'expired'].includes(order.status);
export { serviceCategoryName as categoryName } from './serviceCatalogue.js';
export function nextOrder(orders, now = new Date()) {
  return orders.filter(order => activeOrder(order) && new Date(order.endsAt) > now)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];
}

// ── Review fixes: one date/time language across the app (#32), short references (#31) ──
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYearFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
export const day = value => (new Date(value).getFullYear() === new Date().getFullYear() ? dayFormat : dayYearFormat).format(new Date(value));
export const time = value => timeFormat.format(new Date(value));
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
// "Tue, 24 Nov · 18:00–22:00" or "Tue, 24 Nov 18:00 – Wed, 25 Nov 01:00"
export const when = item => sameDay(item.startsAt, item.endsAt) ? `${day(item.startsAt)} · ${time(item.startsAt)}–${time(item.endsAt)}` : `${day(item.startsAt)} ${time(item.startsAt)} – ${day(item.endsAt)} ${time(item.endsAt)}`;
// "14:00–18:00" on one day; "14:00 → Fri 27 Nov, 14:00" when the rental ends on another day.
export const timeRange = item => {
  const start = new Date(item.startsAt), end = new Date(item.endsAt);
  return start.toDateString() === end.toDateString() ? `${time(start)}–${time(end)}` : `${time(start)} → ${day(end)}, ${time(end)}`;
};
export const durationText = item => { const h = hours(item); return h >= 24 && h % 24 === 0 ? `${h / 24} ${h === 24 ? 'day' : 'days'}` : `${h} ${h === 1 ? 'hour' : 'hours'}`; };
export const hours = item => Math.round((new Date(item.endsAt) - new Date(item.startsAt)) / 360000) / 10;
export const shortRef = id => '#' + String(id || '').replace(/^ORD-/i, '').replace(/-/g, '').slice(0, 6).toUpperCase();
export function relative(value, now = new Date()) {
  const ms = new Date(value) - now, d = Math.round(ms / 86400000);
  if (Math.abs(ms) < 3600000) return ms >= 0 ? 'within the hour' : 'just now';
  if (Math.abs(ms) < 86400000) { const h = Math.round(Math.abs(ms) / 3600000); return ms > 0 ? `in ${h} h` : `${h} h ago`; }
  return d > 0 ? `in ${d} day${d === 1 ? '' : 's'}` : `${-d} day${d === -1 ? '' : 's'} ago`;
}
// change deadline as a countdown: tone drives colour (ok / soon / closed)
export function deadline(value, now = new Date()) {
  const ms = new Date(value) - now, days = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000);
  if (ms <= 0) return { tone: 'closed', label: 'Change window closed' };
  return { tone: days < 3 ? 'soon' : 'ok', label: days >= 1 ? `${days} day${days === 1 ? '' : 's'} left to change` : `${h} h left to change` };
}
