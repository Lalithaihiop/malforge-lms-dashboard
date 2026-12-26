import { useState, useEffect, useCallback } from 'react';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { Table, Th, Td } from './ui/Table';

const ACTION_OPTIONS = [
  { value: '', label: 'All Operations' },
  { value: 'LOGIN_SUCCESS', label: 'Login Success' },
  { value: 'LOGIN_PASSWORD_VERIFIED', label: 'Password Verified (Pre-MFA)' },
  { value: 'LOGIN_FAILED', label: 'Login Failed' },
  { value: 'AUTHORIZATION_FAILED', label: 'Auth Failed (MFA/Brute)' },
  { value: 'MFA_ENABLED', label: 'MFA Enrolled' },
  { value: 'MFA_RESET', label: 'MFA Stripped/Cycled' },
  { value: 'MFA_BACKUP_CODES_REGENERATED', label: 'Backup Codes Regenerated' },
  { value: 'MFA_LOCKOUT_CLEARED', label: 'Lockout Cleared' },
  { value: 'USER_CREATED', label: 'User Created' },
  { value: 'USER_DELETED', label: 'User Purged' },
  { value: 'ALL_SESSIONS_INVALIDATED', label: 'Mass Sessions Invalidated' },
  { value: 'ACCESS_DENIED', label: 'Security Blocks' },
  { value: 'QUIZ_PASSED', label: 'Quiz Passed (>=70%)' },
  { value: 'QUIZ_FAILED', label: 'Quiz Failed' },
  { value: 'MODULE_COMPLETED', label: 'Module Completed' },
  { value: 'QUIZ_CREATED', label: 'Quiz Created' },
  { value: 'QUIZ_UPDATED', label: 'Quiz Updated' },
];

export default function AdminAuditTab({ authFetch, toast }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLogs, setTotalLogs] = useState(0);

  // Filters
  const [filterAction, setFilterAction] = useState('');
  const [filterActor, setFilterActor] = useState('');

  const fetchLogs = useCallback(async (targetPage = 1) => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams({ page: targetPage, limit: 50 });
      if (filterAction) queryParams.append('action', filterAction);
      if (filterActor) queryParams.append('actor', filterActor);

      const res = await authFetch(`/auth/audit-logs?${queryParams.toString()}`);
      const data = await res.json();

      if (!res.ok) throw new Error(data.message || 'Failed to pull audit logs');

      setLogs(data.logs || []);
      setPage(data.page);
      setTotalPages(data.pages);
      setTotalLogs(data.total);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [authFetch, toast, filterAction, filterActor]);

  useEffect(() => {
    fetchLogs(page);
  }, [fetchLogs, page]);

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    setPage(1); // Reset to first page
    fetchLogs(1);
  };

  const handleExportCSV = async () => {
    try {
      // Due to active limits, CSV pulls the maximum 200 telemetry bounds per strict backend policy
      toast.success("Querying bulk telemetry for CSV...");
      const queryParams = new URLSearchParams({ page: 1, limit: 200 });
      if (filterAction) queryParams.append('action', filterAction);
      if (filterActor) queryParams.append('actor', filterActor);

      const res = await authFetch(`/auth/audit-logs?${queryParams.toString()}`);
      const data = await res.json();

      if (!res.ok) throw new Error(data.message);

      const exportLogs = data.logs || [];
      const headers = ['Timestamp', 'Action', 'Actor Name', 'Target', 'Details', 'IP Address', 'Request ID'];

      // Helper: escape a CSV field by wrapping in quotes and doubling internal quotes
      const esc = (val) => {
        const s = String(val ?? '').replace(/\n/g, ' ');
        return '"' + s.replace(/"/g, '""') + '"';
      };

      const rows = exportLogs.map(l => [
        esc(new Date(l.createdAt).toISOString()),
        esc(l.action),
        esc(l.actorName || 'system'),
        esc(l.target || 'N/A'),
        esc(l.details || ''),
        esc(l.ip || 'N/A'),
        esc(l.requestId || 'N/A')
      ]);

      const csvContent = "data:text/csv;charset=utf-8,"
        + headers.join(',') + "\n"
        + rows.map(e => e.join(',')).join("\n");

      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `malforge_scada_export_${new Date().getTime()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      toast.error('Failed to export CSV. Telemetry unreachable.');
    }
  };

  const getSeverityStyle = (action) => {
    const danger = ['AUTHORIZATION_FAILED', 'ACCESS_DENIED', 'USER_DELETED', 'ALL_SESSIONS_INVALIDATED', 'SESSIONS_INVALIDATED'];
    const warning = ['LOGIN_FAILED', 'PASSWORD_RESET', 'USER_DEACTIVATED', 'MFA_RESET', 'QUIZ_FAILED'];
    const success = ['LOGIN_SUCCESS', 'USER_ACTIVATED', 'MFA_LOCKOUT_CLEARED', 'MFA_ENABLED', 'MFA_BACKUP_CODES_REGENERATED', 'QUIZ_PASSED', 'MODULE_COMPLETED'];
    const info = ['QUIZ_CREATED', 'QUIZ_UPDATED'];

    if (danger.includes(action)) return { color: 'var(--accent-primary)' };
    if (warning.includes(action)) return { color: '#f59e0b' };
    if (success.includes(action)) return { color: 'var(--success)' };
    if (info.includes(action)) return { color: '#06b6d4' };
    return { color: 'var(--text-300)' };
  };

  return (
    <div className="animate-fade-in">
      {/* Analytics Action Bar */}
      <div className="admin-grid" style={{ marginBottom: '1.5rem', gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <div className="admin-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <form onSubmit={handleFilterSubmit} style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap', flex: '1 1 auto' }}>
            <div style={{ flex: '1 1 200px' }}>
              <Select
                label="Operation Type"
                name="action"
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value)}
                options={ACTION_OPTIONS}
              />
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <Input
                label="Identity Trace (Actor Name)"
                name="actor"
                value={filterActor}
                onChange={(e) => setFilterActor(e.target.value)}
                placeholder="e.g. system, admin..."
              />
            </div>
            <div style={{ paddingBottom: '0.15rem' }}>
              <Button type="submit" variant="secondary" loading={loading} style={{ height: '38px' }}>
                Run Query
              </Button>
            </div>
          </form>

          <div style={{ paddingBottom: '0.15rem' }}>
            <Button variant="primary" onClick={handleExportCSV} style={{ height: '38px', gap: '8px' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              Export CSV
            </Button>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="admin-table-section">
        <div className="admin-table-header">
          <h2>Security Information & Event Management (SIEM)</h2>
          <span className="admin-table-count">{totalLogs} events captured</span>
        </div>

        {loading && logs.length === 0 ? (
          <div className="loading-container">
            <div className="spinner" />
            <span className="loading-text">Processing telemetry layer…</span>
          </div>
        ) : logs.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 1rem', textAlign: 'center' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '14px', background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.25rem' }}>No telemetry data</h3>
            <p style={{ color: 'var(--text-400)', fontSize: '0.9rem' }}>No audit events match your query parameters.</p>
          </div>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th>Timestamp [UTC]</Th>
                  <Th>Threat Action</Th>
                  <Th>Actor Source</Th>
                  <Th>Target Vector</Th>
                  <Th>Forensic Details</Th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log._id}>
                    <Td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-400)', whiteSpace: 'nowrap' }}>
                      {new Date(log.createdAt).toISOString().replace('T', ' ').substring(0, 19)}
                    </Td>
                    <Td style={{ fontWeight: 600, ...getSeverityStyle(log.action) }}>
                      {log.action}
                    </Td>
                    <Td style={{ color: 'var(--text-100)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>
                      {log.actorName}
                    </Td>
                    <Td style={{ color: 'var(--text-300)' }}>
                      {log.target || '—'}
                    </Td>
                    <Td style={{ color: 'var(--text-300)', fontSize: '0.8rem', maxWidth: '400px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.details}>
                      {log.details || '—'}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 1.5rem', borderTop: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-400)' }}>
                  Page {page} of {totalPages}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                  >
                    ← Previous
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                  >
                    Next →
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
