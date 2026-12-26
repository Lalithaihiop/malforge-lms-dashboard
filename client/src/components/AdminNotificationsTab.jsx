import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bell, CheckCircle2, Clock3, Megaphone, Search, Send, Trash2 } from 'lucide-react';

const fieldClass = 'management-input';

export default function AdminNotificationsTab({ authFetch, toast }) {
  const [searchParams] = useSearchParams();
  const view = searchParams.get('view') === 'sent' ? 'sent' : 'create';
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState('admin');
  const [channel, setChannel] = useState('all');
  const [broadcast, setBroadcast] = useState(true);
  const [sent, setSent] = useState([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterChannel, setFilterChannel] = useState(searchParams.get('filter') || 'all');

  useEffect(() => {
    const nextChannel = searchParams.get('filter') || 'all';
    setFilterChannel(['all', 'windows', 'android'].includes(nextChannel) ? nextChannel : 'all');
  }, [searchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterChannel !== 'all') params.set('channel', filterChannel);
      if (filterType !== 'all') params.set('type', filterType);
      if (search.trim()) params.set('q', search.trim());
      const response = await authFetch(`/notifications/sent?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load sent notifications');
      setSent(data.notifications || []);
    } catch (error) {
      setSent([]);
      toast.error(error.message);
    } finally { setLoading(false); }
  }, [authFetch, filterChannel, filterType, search, toast]);

  useEffect(() => {
    if (view !== 'sent') return undefined;
    const timer = setTimeout(load, search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [view, load, search]);

  const handleSend = async event => {
    event.preventDefault();
    if (!title.trim() || !message.trim()) return toast.error('Title and message required');
    setSending(true);
    try {
      const response = await authFetch('/notifications', {
        method: 'POST',
        body: JSON.stringify({ title, message, type, channel, broadcast }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to send notification');
      toast.success('Notification sent successfully');
      setTitle(''); setMessage(''); setType('admin'); setChannel('all'); setBroadcast(true);
    } catch (error) { toast.error(error.message); }
    finally { setSending(false); }
  };

  const handleDelete = async id => {
    if (!window.confirm('Delete this notification?')) return;
    try {
      const response = await authFetch(`/notifications/${id}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Failed to delete notification');
      toast.success('Notification deleted');
      await load();
    } catch (error) { toast.error(error.message); }
  };

  const totalRead = sent.reduce((sum, notification) => sum + (notification.readBy?.length || 0), 0);

  return <div className="management-screen animate-fade-in">
    <header className="management-header">
      <div className="management-header-icon"><Bell size={21} /></div>
      <div><p className="management-eyebrow">COMMUNICATION CENTER</p><h2>{view === 'create' ? 'Create notification' : 'Sent notifications'}</h2><p>{view === 'create' ? 'Write a clear announcement and choose which students should receive it.' : 'Review, search, and manage notifications sent from your workspace.'}</p></div>
    </header>

    {view === 'create' ? <div className="management-layout">
      <section className="management-surface notification-compose">
        <div className="management-section-heading"><div><span className="management-kicker">NEW MESSAGE</span><h3>Compose announcement</h3></div><span className="management-icon-chip"><Megaphone size={18} /></span></div>
        <form onSubmit={handleSend} className="management-form">
          <label className="management-field"><span>Title</span><input className={fieldClass} value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Scheduled platform maintenance" required /></label>
          <label className="management-field"><span>Message</span><textarea className={fieldClass} value={message} onChange={event => setMessage(event.target.value)} maxLength={1000} rows={7} placeholder="Share the details students need to know…" required /><small>{message.length}/1000 characters</small></label>
          <div className="management-form-row">
            <label className="management-field"><span>Notification type</span><select className={fieldClass} value={type} onChange={event => setType(event.target.value)}><option value="admin">Admin announcement</option><option value="general">General notification</option></select></label>
            <label className="management-field"><span>Course audience</span><select className={fieldClass} value={channel} onChange={event => setChannel(event.target.value)}><option value="all">All platforms</option><option value="windows">Windows students</option><option value="android">Android students</option></select></label>
          </div>
          <label className="management-check"><input type="checkbox" checked={broadcast} onChange={event => setBroadcast(event.target.checked)} /><span><strong>Broadcast to all matching students</strong><small>Deliver this notification to every student in the selected audience.</small></span></label>
          <div className="management-form-actions"><span>Students will see this in their notification inbox.</span><button className="btn btn-primary management-primary-button" disabled={sending}><Send size={16} />{sending ? 'Sending…' : 'Send notification'}</button></div>
        </form>
      </section>
      <aside className="management-aside">
        <section className="management-surface notification-guidance"><span className="management-icon-chip"><CheckCircle2 size={18} /></span><h3>Before you send</h3><p>Keep announcements focused, include dates or actions when needed, and select the course audience that should receive this message.</p></section>
        <section className="management-surface notification-preview"><span className="management-kicker">PREVIEW</span><div className="notification-preview-card"><span className="notification-preview-tag">{type === 'admin' ? 'ADMIN' : 'GENERAL'} · {channel.toUpperCase()}</span><strong>{title || 'Your notification title'}</strong><p>{message || 'Your announcement preview will appear here as you write.'}</p></div></section>
      </aside>
    </div> : <>
      <div className="management-stat-grid">
        <div className="management-stat"><span>Matching messages</span><strong>{sent.length}</strong><small><Bell size={14} /> Based on current filters</small></div>
        <div className="management-stat"><span>Read receipts</span><strong>{totalRead}</strong><small><CheckCircle2 size={14} /> Across matching messages</small></div>
        <div className="management-stat"><span>Current audience</span><strong>{filterChannel === 'all' ? 'All' : filterChannel}</strong><small><Megaphone size={14} /> Platform filter</small></div>
      </div>
      <section className="management-surface">
        <div className="management-list-heading"><div><span className="management-kicker">MESSAGE HISTORY</span><h3>Sent notifications</h3></div><span className="management-count">{sent.length} results</span></div>
        <div className="management-toolbar">
          <label className="management-search"><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search title or message" aria-label="Search sent notifications" /></label>
          <select className={fieldClass} value={filterType} onChange={event => setFilterType(event.target.value)} aria-label="Filter notification type"><option value="all">All types</option><option value="admin">Admin</option><option value="general">General</option></select>
          <select className={fieldClass} value={filterChannel} onChange={event => setFilterChannel(event.target.value)} aria-label="Filter platform"><option value="all">All platforms</option><option value="windows">Windows</option><option value="android">Android</option></select>
        </div>
        {loading ? <div className="management-empty"><span className="management-loading-dot" /><p>Loading notifications…</p></div> : sent.length === 0 ? <div className="management-empty"><span className="management-empty-icon"><Bell size={22} /></span><h3>No notifications found</h3><p>Try changing the filters or send a new announcement.</p></div> : <div className="notification-list">{sent.map(notification => <article key={notification._id} className="notification-row"><div className="notification-row-icon"><Bell size={17} /></div><div className="notification-row-content"><div className="notification-row-top"><h4>{notification.title}</h4><button type="button" className="management-icon-button danger" onClick={() => handleDelete(notification._id)} aria-label={`Delete ${notification.title}`} title="Delete notification"><Trash2 size={16} /></button></div><p>{notification.message}</p><div className="notification-row-meta"><span className={`management-pill ${notification.type}`}>{notification.type === 'admin' ? 'Admin' : 'General'}</span><span className="management-pill neutral">{notification.channel === 'all' ? 'All platforms' : notification.channel}</span><span><CheckCircle2 size={14} /> {notification.readBy?.length || 0} read</span><span><Clock3 size={14} /> {new Date(notification.createdAt).toLocaleString()}</span></div></div></article>)}</div>}
      </section>
    </>}
  </div>;
}
