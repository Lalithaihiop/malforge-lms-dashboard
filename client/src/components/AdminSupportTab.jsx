import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, LifeBuoy, MessageCircle, Search } from 'lucide-react';

const inputStyle = { width: '100%', padding: '0.65rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-100)' };
const avatarStyle = { width: 40, height: 40, borderRadius: '50%', objectFit: 'cover', background: 'var(--bg-0)', flexShrink: 0 };

function Avatar({ src, name }) {
  return <img src={src || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || 'User')}`} alt="" style={avatarStyle} />;
}

export default function AdminSupportTab({ authFetch, toast }) {
  const [searchParams] = useSearchParams();
  const [queries, setQueries] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [reply, setReply] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('filter') === 'resolved' ? 'Resolved' : 'All');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const selected = queries.find(query => query._id === selectedId) || null;
  const visibleQueries = queries.filter(query => {
    if (statusFilter !== 'All' && query.status !== statusFilter) return false;
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return [query.subject, query.user?.username, query.user?.fullName, query.user?.email, ...(query.messages || []).map(message => message.message)]
      .some(value => String(value || '').toLowerCase().includes(term));
  });
  const openCount = queries.filter(query => query.status === 'Open').length;
  const activeCount = queries.filter(query => query.status === 'In Progress').length;
  const resolvedCount = queries.filter(query => query.status === 'Resolved').length;

  const refresh = useCallback(async preferredId => {
    try {
      const response = await authFetch('/support/admin/all');
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load support queries');
      const next = data.queries || [];
      setQueries(next);
      setSelectedId(current => preferredId || (next.some(query => query._id === current) ? current : next[0]?._id || ''));
    } catch (error) { toast.error(error.message); }
    finally { setLoading(false); }
  }, [authFetch, toast]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => { setStatusFilter(searchParams.get('filter') === 'resolved' ? 'Resolved' : 'All'); }, [searchParams]);
  useEffect(() => {
    if (visibleQueries.length && !visibleQueries.some(query => query._id === selectedId)) setSelectedId(visibleQueries[0]._id);
  }, [visibleQueries, selectedId]);
  useEffect(() => {
    const stream = new EventSource('/api/support/events');
    const sync = event => {
      let payload = {};
      try { payload = JSON.parse(event.data || '{}'); } catch {}
      refresh(event.type === 'new-query' ? payload.queryId : undefined);
    };
    ['new-query', 'new-message', 'status-changed'].forEach(type => stream.addEventListener(type, sync));
    return () => { ['new-query', 'new-message', 'status-changed'].forEach(type => stream.removeEventListener(type, sync)); stream.close(); };
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => refresh(), 4000);
    return () => clearInterval(timer);
  }, [refresh]);

  const sendReply = async event => {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    setSending(true);
    try {
      const response = await authFetch(`/support/${selected._id}/messages`, { method: 'POST', body: JSON.stringify({ message: reply }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not send reply');
      setReply('');
      await refresh(selected._id);
    } catch (error) { toast.error(error.message); }
    finally { setSending(false); }
  };

  const updateStatus = async status => {
    if (!selected) return;
    try {
      const response = await authFetch(`/support/${selected._id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not update status');
      setQueries(current => current.map(query => query._id === selected._id ? { ...query, status: data.query.status } : query));
      toast.success(`Ticket marked ${status.toLowerCase()}`);
    } catch (error) { toast.error(error.message); }
  };

  return <div className="management-screen animate-fade-in">
    <header className="management-header"><div className="management-header-icon"><LifeBuoy size={21} /></div><div><p className="management-eyebrow">STUDENT CARE</p><h2>Support inbox</h2><p>Review student tickets, continue conversations, and track resolution status.</p></div></header>
    <div className="management-stat-grid support-stats"><div className="management-stat"><span>Open</span><strong>{openCount}</strong><small><LifeBuoy size={14} /> Awaiting review</small></div><div className="management-stat"><span>In progress</span><strong>{activeCount}</strong><small><MessageCircle size={14} /> Active conversations</small></div><div className="management-stat"><span>Resolved</span><strong>{resolvedCount}</strong><small><CheckCircle2 size={14} /> Closed tickets</small></div></div>
    <div className="support-workspace">
      <section className="management-surface support-inbox">
        <div className="management-list-heading"><div><span className="management-kicker">TICKET QUEUE</span><h3>All queries</h3></div><span className="management-count">{visibleQueries.length} shown</span></div>
        <div className="management-toolbar support-filter-toolbar"><label className="management-search"><Search size={17} /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email, subject" aria-label="Search support queries" /></label><select className="management-input" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter queries by status"><option>All</option><option>Open</option><option>In Progress</option><option>Resolved</option></select></div>
        {loading && <div className="management-empty compact"><p>Loading tickets…</p></div>}
        {!loading && queries.length === 0 && <div className="management-empty compact"><span className="management-empty-icon"><LifeBuoy size={21} /></span><h3>{statusFilter === 'Resolved' ? 'No tickets have been resolved yet' : 'Your inbox is clear'}</h3><p>{statusFilter === 'Resolved' ? 'Resolved tickets will appear here.' : 'New student support tickets will appear here.'}</p></div>}
        {!loading && queries.length > 0 && visibleQueries.length === 0 && <div className="management-empty compact"><span className="management-empty-icon"><Search size={20} /></span><h3>{statusFilter === 'Resolved' && !search.trim() ? 'No tickets have been resolved yet' : 'No matching tickets'}</h3><p>Try another status or search term.</p></div>}
        <div className="support-ticket-list">{visibleQueries.map(query => <button key={query._id} type="button" onClick={() => setSelectedId(query._id)} className={`support-ticket-item${query._id === selectedId ? ' selected' : ''}`}><strong>{query.subject}</strong><span>{query.user?.email || 'Student account'}</span><small>{query.user?.fullName || query.user?.username || 'Student'} · {query.status} · {new Date(query.lastMessageAt || query.createdAt).toLocaleString()}</small></button>)}</div>
      </section>
      <section className="management-surface support-conversation">
        {!selected ? <div className="management-empty compact"><span className="management-empty-icon"><MessageCircle size={21} /></span><h3>Select a ticket</h3><p>Choose a conversation from the inbox to view and reply.</p></div> : <>
          <header className="support-chat-header"><Avatar src={selected.user?.avatar || selected.messages?.[0]?.avatar} name={selected.user?.username} /><div className="support-chat-identity"><strong>{selected.subject}</strong><span>{selected.user?.email}</span>{selected.user?.fullName && <small>{selected.user.fullName}</small>}</div><select aria-label="Ticket status" value={selected.status} onChange={event => updateStatus(event.target.value)} className="management-input support-status-select"><option>Open</option><option>In Progress</option><option>Resolved</option></select></header>
          <div className="support-message-list">{(selected.messages || []).map(item => { const own = item.senderRole === 'admin'; return <article key={item._id} className={`support-message${own ? ' own' : ''}`}><Avatar src={item.avatar} name={item.senderName} /><div className="support-message-content"><div className="support-message-meta"><span>{item.senderName} · {item.senderEmail}</span><time>{new Date(item.createdAt).toLocaleString()}</time></div><div className="support-message-bubble">{item.message}</div></div></article>; })}</div>
          <form onSubmit={sendReply} className="support-reply-form"><textarea value={reply} onChange={event => setReply(event.target.value)} maxLength={5000} rows={2} placeholder="Write a thoughtful reply…" className="management-input" required /><button disabled={sending || !reply.trim()} className="btn btn-primary management-primary-button" type="submit">{sending ? 'Sending…' : 'Send reply'}</button></form>
        </>}
      </section>
    </div>
  </div>;
}
