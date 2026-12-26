import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useSearchParams } from 'react-router-dom';

export default function NotificationsPage() {
  const { authFetch, user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';
  const [searchParams] = useSearchParams();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState(() => ['general', 'admin'].includes(searchParams.get('type')) ? searchParams.get('type') : 'all'); // all | general | admin | unread

  // create form (admin)
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState('admin');
  const [channel, setChannel] = useState('all');

  // sent (admin)
  const [sent, setSent] = useState([]);
  const [sentFilter, setSentFilter] = useState('all');
  const [sentChannel, setSentChannel] = useState('all');

  const loadInbox = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all' && filter !== 'unread') params.set('type', filter);
      if (filter === 'unread') params.set('unread', 'true');
      const r = await authFetch('/notifications?' + params.toString());
      const d = await r.json();
      setItems(d.notifications || []);
      setUnreadCount(typeof d.unreadCount === 'number' ? d.unreadCount : 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  const loadSent = async () => {
    if (!isAdmin) return;
    try {
      const params = new URLSearchParams();
      if (sentFilter !== 'all') params.set('type', sentFilter);
      if (sentChannel !== 'all') params.set('channel', sentChannel);
      const r = await authFetch('/notifications/sent?' + params.toString());
      const d = await r.json();
      setSent(d.notifications || []);
    } catch {
      setSent([]);
    }
  };

  const loadUnreadCount = async () => {
    try {
      const r = await authFetch('/notifications/unread-count');
      const d = await r.json();
      if (typeof d.count === 'number') setUnreadCount(d.count);
    } catch {}
  };

  useEffect(() => { loadInbox(); }, [filter]);
  useEffect(() => { loadSent(); }, [sentFilter, sentChannel]);
  useEffect(() => { loadUnreadCount(); }, []);

  const markRead = async (id) => {
    try {
      await authFetch('/notifications/' + id + '/read', { method: 'POST' });
      setItems(prev => prev.map(n => n._id === id ? { ...n, isRead: true } : n));
      setUnreadCount(c => Math.max(0, c - 1));
    } catch {}
  };

  const markAllRead = async () => {
    try {
      await authFetch('/notifications/read-all', { method: 'POST' });
      setItems(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadCount(0);
      toast.success('All marked as read');
    } catch {
      toast.error('Failed');
    }
  };

  const create = async (e) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) { toast.error('Title and message required'); return; }
    try {
      const r = await authFetch('/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, message, type, channel, broadcast: true }),
      });
      if (r.ok) {
        toast.success('Notification sent');
        setTitle(''); setMessage(''); setType('admin'); setChannel('all');
        loadInbox(); loadSent();
      } else {
        const d = await r.json().catch(() => ({}));
        toast.error(d.message || 'Failed');
      }
    } catch {
      toast.error('Failed');
    }
  };

  const handleDeleteSent = async (id) => {
    if (!window.confirm('Delete this notification?')) return;
    try {
      const r = await authFetch('/notifications/' + id, { method: 'DELETE' });
      if (r.ok) { toast.success('Deleted'); loadSent(); loadInbox(); }
      else toast.error('Failed to delete');
    } catch {
      toast.error('Failed to delete');
    }
  };

  return (
    <div className="notifications-page" style={{ padding: '1.5rem' }}>
      <div className="screen-heading notifications-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h1 style={{ margin: 0 }}>Notifications {unreadCount > 0 && <span style={{ fontSize: '0.9rem', color: 'var(--accent-cyan)' }}>({unreadCount} unread)</span>}</h1>
        <button onClick={markAllRead} className="btn btn-secondary btn-sm" disabled={unreadCount === 0}>Mark all as read</button>
      </div>

      {isAdmin && (
        <div className="admin-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
          <h3 style={{ marginBottom: '1rem' }}>Create Notification</h3>
          <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" />
            <textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Message" rows={3} style={{ width: '100%', padding: '0.6rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-100)' }} />
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <select value={type} onChange={e => setType(e.target.value)} style={{ flex: 1, padding: '0.6rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-100)' }}>
                <option value="admin">Admin</option>
                <option value="general">General</option>
              </select>
              <select value={channel} onChange={e => setChannel(e.target.value)} style={{ flex: 1, padding: '0.6rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-100)' }}>
                <option value="all">All Platforms</option>
                <option value="windows">Windows</option>
                <option value="android">Android</option>
              </select>
              <Button type="submit">Create &amp; Send</Button>
            </div>
          </form>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {['all','general','admin','unread'].map(f => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: '6px 14px', borderRadius: 8, border: '1px solid var(--border)', background: filter===f ? 'var(--accent-cyan-dim)' : 'var(--bg-0)', color: filter===f ? 'var(--accent-cyan)' : 'var(--text-400)', cursor: 'pointer', textTransform: 'capitalize' }}>{f}</button>
        ))}
      </div>

      {loading && <p style={{ color: 'var(--text-400)' }}>Loading...</p>}
      {!loading && items.length === 0 && <p style={{ color: 'var(--text-400)' }}>No notifications.</p>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '2rem' }}>
        {items.map(n => {
          const isRead = n.isRead || (Array.isArray(n.readBy) && n.readBy.some(id => id.toString() === user?._id?.toString()));
          return (
            <div key={n._id} style={{ padding: '1rem', borderRadius: 10, border: '1px solid var(--border)', background: isRead ? 'var(--bg-1)' : 'var(--bg-0)', opacity: isRead ? 0.85 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontWeight: 600, color: 'var(--text-100)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {!isRead && <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--accent-cyan)', display: 'inline-block' }} />}
                    {n.title}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-500)', marginTop: '0.25rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ padding: '1px 6px', borderRadius: 4, background: 'var(--bg-0)', border: '1px solid var(--border)' }}>{n.type}</span>
                    <span>{n.channel}</span>
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                    {n.createdBy?.username && <span>by {n.createdBy.username}</span>}
                  </div>
                </div>
                {!isRead && (
                  <button onClick={() => markRead(n._id)} className="btn btn-secondary btn-sm">Mark read</button>
                )}
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-300)', marginTop: '0.5rem', whiteSpace: 'pre-wrap' }}>{n.message}</div>
            </div>
          );
        })}
      </div>
      {isAdmin && (
        <>
          <h2 style={{ marginBottom: '0.75rem' }}>Sent Notifications</h2>
          <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
            {['all','general','admin'].map(f => (
              <button key={f} onClick={() => setSentFilter(f)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border)', background: sentFilter===f ? 'var(--accent-cyan-dim)' : 'var(--bg-0)', color: sentFilter===f ? 'var(--accent-cyan)' : 'var(--text-400)', cursor: 'pointer', fontSize: '0.75rem' }}>{f}</button>
            ))}
            {['all','windows','android'].map(f => (
              <button key={f} onClick={() => setSentChannel(f)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border)', background: sentChannel===f ? 'var(--accent-cyan-dim)' : 'var(--bg-0)', color: sentChannel===f ? 'var(--accent-cyan)' : 'var(--text-400)', cursor: 'pointer', fontSize: '0.75rem' }}>{f}</button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {sent.length === 0 && <p style={{ color: 'var(--text-400)' }}>No sent notifications.</p>}
            {sent.map(n => (
              <div key={n._id} style={{ padding: '0.75rem', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-100)' }}>{n.title}</div>
                  <button onClick={() => handleDeleteSent(n._id)} style={{ padding: '2px 8px', borderRadius: 6, border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-400)', cursor: 'pointer', fontSize: '0.7rem' }}>Delete</button>
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)' }}>{n.message}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-500)', marginTop: '0.25rem' }}>{n.type} • {n.channel} • Read by {Array.isArray(n.readBy) ? n.readBy.length : 0} • {new Date(n.createdAt).toLocaleString()}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
