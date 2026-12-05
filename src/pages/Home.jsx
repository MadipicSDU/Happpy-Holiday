import React from 'react';
import { ArrowUpRight, ArrowRight, CalendarDays, Building2, Users } from 'lucide-react';
import { PageHeading, EmptyState, Status } from '../components/UI';
import { nextOrder, activeOrder, period, money } from '../utils';

export default function Home({ currentUser, orders, onNavigate }) {
  const next = nextOrder(orders), active = orders.filter(activeOrder);
  const stats = [
    { label: 'Active bookings', value: active.length, note: 'Upcoming and in progress' },
    { label: 'Pending review', value: orders.filter(order => order.status === 'pending').length, note: 'Waiting for a manager' },
    { label: 'Completed', value: orders.filter(order => order.status === 'completed').length, note: 'Past events' },
  ];
  return <>
    <PageHeading title={`Welcome, ${currentUser.displayName.trim().split(/\s+/)[0]}`} description="Find a venue, add services and track your bookings in one place." action={<button className="button primary" onClick={() => onNavigate('spaces')}>Find a venue<ArrowRight size={18} /></button>} />
    <div className="section-heading"><h2>Your next reservation</h2></div>
    {next ? <button className="next-reservation" onClick={() => onNavigate('events')}><div className="next-art"><Building2 size={32} strokeWidth={1.5} /></div><div className="next-info"><Status order={next} /><h3>{next.venue}</h3><p>{next.address}</p><div className="meta"><span><CalendarDays size={16} />{period(next)}</span><span><Users size={16} />{next.guests} guests</span></div></div><div className="next-price"><strong>{money(next.totalAmount)}</strong><span>View booking<ArrowUpRight size={16} /></span></div></button>
      : <EmptyState title="No upcoming reservations" description="Explore the venue catalogue to start planning your event." action={<button className="button secondary" onClick={() => onNavigate('spaces')}>Find a venue<ArrowRight size={16} /></button>} />}
    <div className="section-heading"><h2>Your bookings at a glance</h2><button className="text-button" onClick={() => onNavigate('events')}>View all bookings<ArrowRight size={16} /></button></div>
    <div className="stat-grid stat-grid-3">{stats.map(stat => <section className="panel stat-card" key={stat.label}><span>{stat.label}</span><strong>{stat.value}</strong><p>{stat.note}</p></section>)}</div>
  </>;
}
