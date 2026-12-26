import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { useLocation, useSearchParams } from 'react-router-dom';

const inputStyle = { width: '100%', padding: '0.65rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-100)' };
const avatarStyle = { width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', background: 'var(--bg-0)', flexShrink: 0 };

function Avatar({ src, name }) {
  const fallback = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name || 'User')}`;
  return <img src={src || fallback} alt="" style={avatarStyle} />;
}

export default function SupportPage() {
  const { user, authFetch } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('filter') === 'resolved' ? 'Resolved' : 'All');
  const [subject, setSubject] = useState(() => location.state?.prefillQuery?.subject || '');
  const [message, setMessage] = useState(() => location.state?.prefillQuery?.message || '');
  const requestedQueryId = location.state?.selectedQueryId;
  const [reply, setReply] = useState('');
  const [queries, setQueries] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const selected = queries.find(query => query._id === selectedId) || null;
  const visibleQueries = queries.filter(query => statusFilter === 'All' || query.status === statusFilter);

  useEffect(() => { setStatusFilter(searchParams.get('filter') === 'resolved' ? 'Resolved' : 'All'); }, [searchParams]);
  useEffect(() => {
    if (!visibleQueries.length) {
      setSelectedId('');
    } else if (!visibleQueries.some(query => query._id === selectedId)) {
      setSelectedId(visibleQueries[0]._id);
    }
  }, [visibleQueries, selectedId]);

  const refresh = useCallback(async (preferredId) => {
    try {
      const response = await authFetch('/support/mine');
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load your support queries');
      const next = data.queries || [];
      setQueries(next);
      setSelectedId(current => preferredId || (requestedQueryId && next.some(query => query._id === requestedQueryId) ? requestedQueryId : next.some(query => query._id === current) ? current : next[0]?._id || ''));
    } catch (err) { toast.error(err.message); }
    finally { setLoading(false); }
  }, [authFetch, toast, requestedQueryId]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const stream = new EventSource(`/api/support/${selectedId}/events`);
    const syncThread = () => refresh(selectedId);
    stream.addEventListener('new-message', syncThread);
    stream.addEventListener('status-changed', syncThread);
    return () => {
      stream.removeEventListener('new-message', syncThread);
      stream.removeEventListener('status-changed', syncThread);
      stream.close();
    };
  }, [selectedId, refresh]);

  // Keep threads live across clustered API workers as well as the local event stream.
  useEffect(() => {
    if (!selectedId) return undefined;
    const timer = setInterval(() => refresh(selectedId), 2500);
    return () => clearInterval(timer);
  }, [selectedId, refresh]);

  const submit = async (event) => {
    event.preventDefault();
    if (!subject.trim() || !message.trim()) return toast.error('Subject and message required');
    setSending(true);
    try {
      const response = await authFetch('/support', { method: 'POST', body: JSON.stringify({ subject, message }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not submit the query');
      setSubject(''); setMessage('');
      toast.success('Query sent to support');
      await refresh(data.query._id);
    } catch (err) { toast.error(err.message); }
    finally { setSending(false); }
  };

  const sendReply = async (event) => {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    setSending(true);
    try {
      const response = await authFetch(`/support/${selected._id}/messages`, { method: 'POST', body: JSON.stringify({ message: reply }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not send reply');
      setReply('');
      await refresh(selected._id);
    } catch (err) { toast.error(err.message); }
    finally { setSending(false); }
  };

  return <div className="page" style={{ padding: '2rem' }}>
    <header className="screen-heading" style={{ marginBottom: '1.5rem' }}>
      <h1 style={{ margin: 0 }}>Support Queries</h1>
      <p style={{ color: 'var(--text-400)', margin: '0.4rem 0 0' }}>Send a query and continue the conversation here. Support replies appear in this thread.</p>
    </header>
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 360px) minmax(0, 1fr)', gap: '1rem', alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <section className="admin-panel" style={{ padding: '1.25rem' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '0.8rem' }}>Raise a Ticket</h2>
          <form onSubmit={submit} style={{ display: 'grid', gap: '0.65rem' }}>
            <input value={subject} onChange={event => setSubject(event.target.value)} maxLength={160} placeholder="Subject" style={inputStyle} required />
            <textarea value={message} onChange={event => setMessage(event.target.value)} maxLength={5000} placeholder="Describe your issue" rows={4} style={inputStyle} required />
            <button disabled={sending} type="submit" className="btn btn-primary">{sending ? 'Sending…' : 'Send to support'}</button>
          </form>
        </section>
        <section className="admin-panel" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: '0.8rem' }}><h2 style={{ fontSize: '1rem', margin: 0 }}>{statusFilter === 'Resolved' ? 'Resolved Tickets' : 'My Tickets'}</h2><select aria-label="Filter my tickets" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} style={{ ...inputStyle, width: 'auto' }}><option value="All">All tickets</option><option value="Resolved">Resolved</option></select></div>
          {loading && <p style={{ color: 'var(--text-400)' }}>Loading queries…</p>}
          {!loading && queries.length === 0 && <p style={{ color: 'var(--text-400)' }}>{statusFilter === 'Resolved' ? 'No tickets have been resolved yet.' : 'No tickets yet.'}</p>}
          {!loading && queries.length > 0 && visibleQueries.length === 0 && <p style={{ color: 'var(--text-400)' }}>No resolved tickets yet.</p>}
          <div style={{ display: 'grid', gap: 8 }}>{visibleQueries.map(query => <button key={query._id} type="button" onClick={() => setSelectedId(query._id)} style={{ textAlign: 'left', padding: '0.75rem', borderRadius: 8, border: `1px solid ${query._id === selectedId ? 'var(--accent-cyan)' : 'var(--border)'}`, background: query._id === selectedId ? 'var(--bg-2)' : 'var(--bg-1)', color: 'var(--text-100)', cursor: 'pointer' }}><strong style={{ display: 'block' }}>{query.subject}</strong><small style={{ color: 'var(--text-400)' }}>{query.status} · {new Date(query.lastMessageAt || query.createdAt).toLocaleString()}</small></button>)}</div>
        </section>
      </div>

      <section className="admin-panel" style={{ minHeight: 540, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {!selected ? <div style={{ padding: '2rem', color: 'var(--text-400)' }}>Choose a query or send a new one to start a conversation.</div> : <>
          <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '1rem 1.25rem', borderBottom: '1px solid var(--border)' }}>
            <Avatar src={user?.avatar || selected.messages?.[0]?.avatar} name={user?.username} />
            <div style={{ minWidth: 0 }}><strong style={{ display: 'block' }}>{selected.subject}</strong><span style={{ color: 'var(--text-400)', fontSize: '0.8rem' }}>{user?.email} · {selected.status}</span></div>
          </header>
          <div style={{ flex: 1, minHeight: 350, maxHeight: '60vh', overflowY: 'auto', padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {(selected.messages || []).map(item => {
              const own = item.senderRole !== 'admin';
              return <article key={item._id} style={{ display: 'flex', flexDirection: own ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 9 }}>
                <Avatar src={item.avatar} name={item.senderName} />
                <div style={{ maxWidth: 'min(78%, 680px)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: '0.75rem', color: 'var(--text-400)', margin: '0 3px 4px' }}><span>{item.senderName} · {item.senderEmail}</span><span>{new Date(item.createdAt).toLocaleString()}</span></div>
                  <div style={{ whiteSpace: 'pre-wrap', padding: '0.75rem 0.9rem', borderRadius: 12, background: own ? 'var(--accent-primary-dim)' : 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-100)' }}>{item.message}</div>
                </div>
              </article>;
            })}
          </div>
          <form onSubmit={sendReply} style={{ display: 'flex', gap: 8, padding: '1rem 1.25rem', borderTop: '1px solid var(--border)' }}>
            <textarea value={reply} onChange={event => setReply(event.target.value)} maxLength={5000} rows={2} placeholder="Write a reply…" style={{ ...inputStyle, resize: 'vertical' }} required />
            <button disabled={sending || !reply.trim()} className="btn btn-primary" type="submit">Reply</button>
          </form>
        </>}
      </section>
    </div>
  </div>;
}
