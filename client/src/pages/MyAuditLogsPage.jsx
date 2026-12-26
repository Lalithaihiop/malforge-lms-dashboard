import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

export default function MyAuditLogsPage() {
  const { authFetch } = useAuth();
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    authFetch('/auth/my-audit-logs').then(async res => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not load audit log');
      setLogs(data.logs || []);
    }).catch(err => setError(err.message));
  }, [authFetch]);
  return <section className="page-container"><header className="screen-heading"><h1>My Audit Log</h1><p>Recent activity recorded for your account.</p></header>{error && <p role="alert">{error}</p>}{logs.length === 0 && !error ? <p>No audit activity yet.</p> : <div className="table-wrap"><table className="data-table"><thead><tr><th>Action</th><th>Details</th><th>Time</th></tr></thead><tbody>{logs.map(log => <tr key={log._id}><td>{log.action}</td><td>{log.details || '—'}</td><td>{new Date(log.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div>}</section>;
}
