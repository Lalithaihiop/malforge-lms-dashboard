import { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Eye, Unlock, Shield, Lock, Trash2 } from 'lucide-react';
import PropTypes from 'prop-types';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Badge } from './ui/Badge';
import { Table, Th, Td } from './ui/Table';
import AdminUserProfileModal from './AdminUserProfileModal';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Renders '—' instead of "Invalid Date" for null/undefined/bad values. */
function safeDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
}

// ---------------------------------------------------------------------------
// Confirmation Modal  (zero external deps)
// ---------------------------------------------------------------------------
function ConfirmModal({ pending, onConfirm, onCancel }) {
  if (!pending) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(3px)',
      }}
      onClick={onCancel}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg-0, #111)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-md, 8px)',
          padding: '1.5rem 2rem',
          maxWidth: 420, width: '90%',
          boxShadow: '0 24px 64px rgba(0,0,0,0.5)',
        }}
      >
        <h3
          id="confirm-title"
          style={{ margin: '0 0 0.5rem', color: 'var(--text-100)', fontSize: '1rem', fontWeight: 600 }}
        >
          Confirm Action
        </h3>
        <p style={{ margin: '0 0 1.5rem', color: 'var(--text-300)', fontSize: '0.9rem', lineHeight: 1.6 }}>
          {pending.message}
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <Button variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
          <Button variant="danger" size="sm" onClick={onConfirm} autoFocus>Confirm</Button>
        </div>
      </div>
    </div>
  );
}

ConfirmModal.propTypes = {
  pending: PropTypes.shape({ message: PropTypes.string.isRequired }),
  onConfirm: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired,
};

// ---------------------------------------------------------------------------
// Hook: per-action in-flight tracking
// ---------------------------------------------------------------------------
function useLoadingKeys() {
  const [keys, setKeys] = useState(() => new Set());

  const start = useCallback((key) => {
    setKeys(prev => { const n = new Set(prev); n.add(key); return n; });
  }, []);

  const stop = useCallback((key) => {
    setKeys(prev => { const n = new Set(prev); n.delete(key); return n; });
  }, []);

  const busy = useCallback((key) => keys.has(key), [keys]);

  return { start, stop, busy };
}

// ---------------------------------------------------------------------------
// Hook: inline confirmation modal
// ---------------------------------------------------------------------------
function useConfirm() {
  const [pending, setPending] = useState(null);

  const request = useCallback((message, onConfirm) => {
    setPending({ message, onConfirm });
  }, []);

  const confirm = useCallback(() => {
    pending?.onConfirm();
    setPending(null);
  }, [pending]);

  const cancel = useCallback(() => setPending(null), []);

  return { pending, request, confirm, cancel };
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function AdminUsersTab({
  authFetch,
  toast,
  users,            // FIX #2 – defaulted to [] in defaultProps
  usersLoading,
  fetchUsers,
  onDeleteRequest,
  currentUserId,    // FIX #5 – required to block self-destructive actions
  totalCardsCount,
}) {
  const location = useLocation();
  const isInviteView = location.hash === '#invite';
  // ── Search & Filter state ──────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [courseFilter, setCourseFilter] = useState('');
  const [inviteCourse, setInviteCourse] = useState('windows');

  // ── Memoised filtered users ──────────────────────────────────────────────
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter(u => {
      if (q && !u.username?.toLowerCase().includes(q) && !u.email?.toLowerCase().includes(q)) return false;
      if (roleFilter && u.role !== roleFilter) return false;
      if (statusFilter) {
        const isMfaLocked = u.mfaLockoutUntil && new Date(u.mfaLockoutUntil).getTime() > Date.now();
        const isLocked = isMfaLocked || u.passwordResetPendingUnlock;
        if (statusFilter === 'active' && (!u.isActive || isLocked)) return false;
        if (statusFilter === 'inactive' && u.isActive) return false;
        if (statusFilter === 'locked' && !isLocked) return false;
      }
      if (courseFilter) {
        const enrolled = u.enrolledCourses || [];
        if (courseFilter === 'windows' && (!enrolled.includes('windows') || enrolled.includes('android'))) return false;
        if (courseFilter === 'android' && (!enrolled.includes('android') || enrolled.includes('windows'))) return false;
        if (courseFilter === 'both' && (!enrolled.includes('windows') || !enrolled.includes('android'))) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter, courseFilter]);

  const clearFilters = () => { setSearch(''); setRoleFilter(''); setStatusFilter(''); setCourseFilter(''); };
  const hasActiveFilter = search || roleFilter || statusFilter || courseFilter;

  const [inviteEmail, setInviteEmail] = useState('');
  const [invites, setInvites] = useState([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [inviteError, setInviteError] = useState(null); // FIX #8

  const { start, stop, busy } = useLoadingKeys();             // FIX #1
  const { pending, request: requestConfirm, confirm, cancel } = useConfirm(); // FIX #4

  const [selectedProfileUserId, setSelectedProfileUserId] = useState(null);
  const [permissionUserId, setPermissionUserId] = useState(null);
  const [permissionValues, setPermissionValues] = useState([]);
  const permissionOptions = [['dashboard', 'Dashboard'], ['modules', 'Modules'], ['projects', 'Projects'], ['audit', 'My audit log'], ['profile', 'Profile'], ['certificates', 'My certificates'], ['notifications', 'Notifications'], ['support', 'Support queries']];
  const openPermissions = (u) => {
    setPermissionUserId(u._id);
    setPermissionValues(u.sidebarPermissions || permissionOptions.map(([key]) => key));
  };
  const savePermissions = async () => {
    try {
      const res = await authFetch(`/auth/users/${permissionUserId}`, { method: 'PATCH', body: JSON.stringify({ sidebarPermissions: permissionValues }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save permissions');
      toast.success('Student access updated');
      setPermissionUserId(null);
      fetchUsers();
    } catch (err) { toast.error(err.message); }
  };

  // FIX #7 – memoised so filters don't re-run on every render
  const pendingInvites = useMemo(() => invites.filter(i => !i.used), [invites]);
  const activeCount = useMemo(() => users.filter(u => u.isActive).length, [users]);
  const inactiveCount = useMemo(() => users.length - activeCount, [users, activeCount]);

  // -------------------------------------------------------------------------
  // Invites
  // -------------------------------------------------------------------------
  const fetchInvites = useCallback(async () => {
    setInvitesLoading(true);
    setInviteError(null);
    try {
      const res = await authFetch('/auth/invites');
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to load invites.');
      setInvites(Array.isArray(data) ? data : []);
    } catch (err) {
      setInvites([]);
      setInviteError(err.message); // FIX #8 – surface the error
    } finally {
      setInvitesLoading(false);
    }
  }, [authFetch]);

  useEffect(() => { fetchInvites(); }, [fetchInvites]);

  const handleGenerateInvite = useCallback(async (e) => {
    e.preventDefault();
    const trimmed = inviteEmail.trim();
    if (!trimmed || busy('gen-invite')) return; // FIX #1

    start('gen-invite');
    try {
      const res = await authFetch('/auth/invites/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed, courseId: inviteCourse }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Invite generation failed.');

      toast.success('Secure Invite Generated');
      setInviteEmail('');
      fetchInvites();

      if (data.code) {
        const link = `${window.location.origin}/invite?token=${data.code}`;
        try {
          await navigator.clipboard.writeText(link);
          toast.success('Invite URL copied to clipboard!');
        } catch {
          toast.error('Auto-copy failed — copy the link manually from the list.');
        }
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      stop('gen-invite');
    }
  }, [authFetch, busy, fetchInvites, inviteEmail, inviteCourse, start, stop, toast]);

  const handleCopyInvite = useCallback(async (code) => {
    if (!code) {
      toast.error('Invite code unavailable for this record.');
      return;
    }
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/invite?token=${code}`);
      toast.success('Copied!');
    } catch {
      toast.error('Clipboard access denied.');
    }
  }, [toast]);

  const handleRevokeInvite = useCallback((id) => {
    // FIX #4 – confirm before destructive action
    requestConfirm(
      'Revoke this invite? The recipient will no longer be able to register.',
      async () => {
        const key = `revoke-${id}`;
        if (busy(key)) return;
        start(key);
        try {
          const res = await authFetch(`/auth/invites/${id}`, { method: 'DELETE' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || 'Revoke failed.');
          toast.success('Invite revoked.');
          fetchInvites();
        } catch (err) {
          toast.error(err.message);
        } finally {
          stop(key);
        }
      }
    );
  }, [authFetch, busy, fetchInvites, requestConfirm, start, stop, toast]);

  // -------------------------------------------------------------------------
  // User actions
  // -------------------------------------------------------------------------
  const toggleUserActive = useCallback((id, isCurrentlyActive) => {
    if (id === currentUserId) {               // FIX #5
      toast.error('You cannot lock your own account.');
      return;
    }
    requestConfirm(                           // FIX #4
      isCurrentlyActive
        ? 'Lock this user? They will immediately lose access.'
        : 'Unlock this user and restore their access?',
      async () => {
        const key = `toggle-${id}`;
        if (busy(key)) return;
        start(key);
        try {
          const res = await authFetch(`/auth/users/${id}/toggle-active`, { method: 'PATCH' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || 'Toggle failed.');
          toast.success('User access updated.');
          fetchUsers();
        } catch (err) {
          toast.error(err.message);
        } finally {
          stop(key);
        }
      }
    );
  }, [authFetch, busy, currentUserId, fetchUsers, requestConfirm, start, stop, toast]);

  const resetUserMfa = useCallback((id) => {
    if (id === currentUserId) {               // FIX #5
      toast.error('Manage your own MFA in account settings.');
      return;
    }
    requestConfirm(                           // FIX #4
      'Strip MFA from this user? They must re-enroll on next login.',
      async () => {
        const key = `mfa-${id}`;
        if (busy(key)) return;
        start(key);
        try {
          const res = await authFetch(`/auth/users/${id}/reset-mfa`, { method: 'PATCH' });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || 'MFA reset failed.');
          toast.success('MFA binding removed.');
          fetchUsers();
        } catch (err) {
          toast.error(err.message);
        } finally {
          stop(key);
        }
      }
    );
  }, [authFetch, busy, currentUserId, fetchUsers, requestConfirm, start, stop, toast]);

  const clearLockout = useCallback(async (id) => {
    // Recovery action — no confirm needed, but still guarded against double-click
    const key = `lockout-${id}`;
    if (busy(key)) return;                    // FIX #1
    start(key);
    try {
      const res = await authFetch(`/auth/users/${id}/clear-lockout`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Clear lockout failed.');
      toast.success('MFA lockout cleared.');
      fetchUsers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      stop(key);
    }
  }, [authFetch, busy, fetchUsers, start, stop, toast]);

  const unlockAfterPasswordReset = useCallback(async (id) => {
    const key = `reset-unlock-${id}`;
    if (busy(key)) return;
    start(key);
    try {
      const res = await authFetch(`/auth/users/${id}/unlock-password-reset`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Could not unlock account.');
      toast.success(data.message || 'Student account unlocked.');
      fetchUsers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      stop(key);
    }
  }, [authFetch, busy, fetchUsers, start, stop, toast]);

  const handleDeleteRequest = useCallback((id, type) => {
    if (id === currentUserId) {               // FIX #5
      toast.error('You cannot purge your own account.');
      return;
    }
    requestConfirm(                           // FIX #4
      'PERMANENTLY purge this user and all associated data? This cannot be undone.',
      () => onDeleteRequest(id, type)
    );
  }, [currentUserId, onDeleteRequest, requestConfirm, toast]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <>
      {/* FIX #4 – modal lives outside the table so it is never clipped */}
      <ConfirmModal pending={pending} onConfirm={confirm} onCancel={cancel} />

      <div className="animate-fade-in">

        {/* ── Top grid (Add New User: form + invites) ─────────────── */}
        {isInviteView && (
        <div className="admin-grid" style={{ marginBottom: '1.5rem' }}>

          {/* Invite panel */}
          <div className="admin-panel" id="invite">
            <div className="admin-panel-title">🎟️ Generate Encrypted Invite</div>
            <form onSubmit={handleGenerateInvite}>
              <div style={{ marginBottom: '1rem' }}>
                <Input
                  label="Target Verified Email"
                  name="email"
                  type="email"
                  value={inviteEmail}
                  onChange={e => setInviteEmail(e.target.value)}
                  placeholder="student@example.com"
                  required
                  disabled={busy('gen-invite')}        // FIX #1
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-300)', marginBottom: '0.4rem' }}>
                  Target Course Curriculum
                </label>
                <select
                  value={inviteCourse}
                  onChange={(e) => setInviteCourse(e.target.value)}
                  disabled={busy('gen-invite')}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem',
                    background: 'var(--bg-0)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--r-md)',
                    color: 'var(--text-100)',
                    fontSize: '0.85rem',
                    fontFamily: 'inherit',
                    outline: 'none',
                  }}
                >
                  <option value="windows">🪟 Windows Offensive Security Development</option>
                  <option value="android">🤖 Android Offensive Security Development</option>
                  <option value="both">⚡ Both Courses (Dual-Curriculum Enrollment)</option>
                </select>
              </div>

              <Button
                type="submit"
                variant="primary"
                style={{ width: '100%', gap: '8px' }}
                disabled={busy('gen-invite')}          // FIX #1
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>
                {busy('gen-invite') ? 'Generating…' : 'Create Mail-Locked Registration URL'}
              </Button>
            </form>

            {/* Active invites list */}
            <div style={{ marginTop: '2rem' }}>
              <h4 style={{ fontSize: '0.85rem', color: 'var(--text-300)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                Active Invites
              </h4>

              {invitesLoading ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)' }}>Loading…</div>
              ) : inviteError ? (
                // FIX #8 – visible error + retry
                <div style={{ fontSize: '0.8rem', color: 'var(--accent-primary)' }}>
                  ⚠ {inviteError}
                  <button
                    onClick={fetchInvites}
                    style={{ marginLeft: '0.5rem', background: 'none', border: 'none', color: 'var(--text-300)', cursor: 'pointer', fontSize: '0.8rem', textDecoration: 'underline' }}
                  >
                    Retry
                  </button>
                </div>
              ) : pendingInvites.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', fontStyle: 'italic' }}>No pending invites out.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {pendingInvites.map(invite => (
                    <div
                      key={invite._id}
                      style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: 'var(--bg-1)', border: '1px solid var(--border)',
                        padding: '0.5rem 0.75rem', borderRadius: 'var(--r-sm)',
                        opacity: busy(`revoke-${invite._id}`) ? 0.5 : 1,
                        transition: 'opacity 0.2s',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.8rem', color: 'var(--text-100)', fontWeight: 500 }}>{invite.email}</span>
                          <span
                            style={{
                              fontSize: '0.65rem',
                              padding: '1px 5px',
                              borderRadius: 'var(--r-full)',
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 600,
                              background: (invite.courseId || 'windows') === 'both' ? 'rgba(168, 85, 247, 0.15)' : (invite.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(6, 182, 212, 0.15)',
                              color: (invite.courseId || 'windows') === 'both' ? '#c084fc' : (invite.courseId || 'windows') === 'android' ? '#10b981' : 'var(--accent-cyan)',
                              border: `1px solid ${(invite.courseId || 'windows') === 'both' ? 'rgba(168, 85, 247, 0.3)' : (invite.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`,
                            }}
                          >
                            {(invite.courseId || 'windows') === 'both' ? '⚡ Dual' : (invite.courseId || 'windows') === 'android' ? '🤖 Android' : '🪟 Win'}
                          </span>
                        </div>
                        {/* FIX #10 – safe date */}
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-400)' }}>
                          Expires: {safeDate(invite.expiresAt)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <Button size="sm" variant="secondary" onClick={() => handleCopyInvite(invite.code)}>
                          Copy
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busy(`revoke-${invite._id}`)} // FIX #1
                          onClick={() => handleRevokeInvite(invite._id)}
                        >
                          {busy(`revoke-${invite._id}`) ? '…' : 'Revoke'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Stats panel */}
          <div className="admin-panel">
            <div className="admin-panel-title">📊 Platform Access Overview</div>
            <div className="dash-stats-grid">
              <div className="dash-stat">
                <div className="dash-stat-value">{users.length}</div>
                <div className="dash-stat-label">Total Users</div>
              </div>
              <div className="dash-stat" style={{ borderColor: 'rgba(52,211,153,0.4)' }}>
                <div className="dash-stat-value" style={{ color: 'var(--success)' }}>{activeCount}</div>
                <div className="dash-stat-label">Active (Live)</div>
              </div>
              <div className="dash-stat" style={{ borderColor: 'rgba(239,68,68,0.4)' }}>
                <div className="dash-stat-value" style={{ color: 'var(--accent-primary)' }}>{inactiveCount}</div>
                <div className="dash-stat-label">Inactive / Pending</div>
              </div>
            </div>
            <div style={{ padding: '1rem', background: 'var(--bg-2)', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', fontSize: '0.85rem', color: 'var(--text-300)', lineHeight: 1.6 }}>
              <span style={{ color: 'var(--text-100)', fontWeight: 600 }}>Access Protocol:</span>{' '}
              New registrations and automated GitHub invitations are <strong style={{ color: 'var(--accent-primary)' }}>Inactive</strong> by default.
              Administrators must manually authorise access below.
            </div>
          </div>
        </div>
        )}

        {/* ── Users table (Identity Registry) ─────────────────────── */}
        {!isInviteView && (
        <div className="admin-table-section" id="users-table">
          <div className="admin-table-header">
            <h2>Identity Registry</h2>
            <span className="admin-table-count">{users.length}</span>
          </div>

          {/* ── Search & Filter Bar ───────────────────────────────────── */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', padding: '0.75rem 1rem', background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', marginBottom: '1rem' }}>
            {/* Search */}
            <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
                <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by username or email..."
                style={{ width: '100%', paddingLeft: '2rem', paddingRight: '0.75rem', height: 36, background: 'var(--bg-0)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', color: 'var(--text-100)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none' }} />
            </div>

            {/* Role pills */}
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[{ v: '', label: 'All Roles' }, { v: 'admin', label: 'Admin' }, { v: 'user', label: 'User' }].map(({ v, label }) => (
                <button key={v} onClick={() => setRoleFilter(v)}
                  style={{
                    padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
                    background: roleFilter === v ? (v === 'admin' ? 'var(--accent-primary-dim)' : 'var(--accent-cyan-dim)') : 'var(--bg-0)',
                    color: roleFilter === v ? (v === 'admin' ? 'var(--accent-primary)' : v === 'user' ? 'var(--accent-cyan)' : 'var(--text-300)') : 'var(--text-400)',
                    borderColor: roleFilter === v ? (v === 'admin' ? 'rgba(239,68,68,0.3)' : 'rgba(6,182,212,0.3)') : 'var(--border)',
                  }}>{label}</button>
              ))}
            </div>

            {/* Status pills */}
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[{ v: '', label: 'All Status' }, { v: 'active', label: '● Active' }, { v: 'inactive', label: '○ Inactive' }, { v: 'locked', label: '⚠ Locked' }].map(({ v, label }) => (
                <button key={v} onClick={() => setStatusFilter(v)}
                  style={{
                    padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
                    background: statusFilter === v ? (v === 'active' ? 'var(--success-dim)' : v === 'inactive' ? 'var(--accent-primary-dim)' : v === 'locked' ? 'rgba(245,158,11,0.1)' : 'var(--bg-2)') : 'var(--bg-0)',
                    color: statusFilter === v ? (v === 'active' ? 'var(--success)' : v === 'inactive' ? 'var(--accent-primary)' : v === 'locked' ? '#f59e0b' : 'var(--text-300)') : 'var(--text-400)',
                    borderColor: statusFilter === v ? (v === 'active' ? 'rgba(16,185,129,0.3)' : v === 'inactive' ? 'rgba(239,68,68,0.3)' : v === 'locked' ? 'rgba(245,158,11,0.3)' : 'var(--border)') : 'var(--border)',
                  }}>{label}</button>
              ))}
            </div>

            {/* Course pills */}
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {[
                { v: '', label: 'All Courses' },
                { v: 'windows', label: '🪟 Windows Only' },
                { v: 'android', label: '🤖 Android Only' },
                { v: 'both', label: '⚡ Both Courses' }
              ].map(({ v, label }) => (
                <button
                  key={v}
                  onClick={() => setCourseFilter(v)}
                  style={{
                    padding: '4px 12px',
                    borderRadius: 'var(--r-full)',
                    fontSize: '0.78rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    border: '1px solid',
                    transition: 'all 0.15s',
                    background: courseFilter === v ? 'rgba(255, 255, 255, 0.12)' : 'var(--bg-0)',
                    color: courseFilter === v ? 'var(--text-100)' : 'var(--text-400)',
                    borderColor: courseFilter === v ? 'rgba(255, 255, 255, 0.35)' : 'var(--border)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Count + Clear */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto' }}>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-400)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{filteredUsers.length}/{users.length} shown</span>
              <AnimatePresence>
                {hasActiveFilter && (
                  <motion.button initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                    onClick={clearFilters}
                    style={{ padding: '3px 10px', borderRadius: 'var(--r-full)', fontSize: '0.75rem', cursor: 'pointer', fontFamily: 'inherit', border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-300)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    Clear
                  </motion.button>
                )}
              </AnimatePresence>
            </div>
          </div>

          {usersLoading ? (
            <div className="loading-container">
              <div className="spinner" />
              <span className="loading-text">Loading identity graph…</span>
            </div>
          ) : users.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 1rem', textAlign: 'center' }}>
              <div style={{ width: 56, height: 56, borderRadius: 14, background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
                </svg>
              </div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.25rem' }}>No telemetry data</h3>
              <p style={{ color: 'var(--text-400)', fontSize: '0.9rem' }}>The identity registry is empty.</p>
            </div>
          ) : filteredUsers.length === 0 ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 1rem', textAlign: 'center' }}>
              <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.75rem' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
              </div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.2rem' }}>No users match your filters</h3>
              <p style={{ color: 'var(--text-400)', fontSize: '0.85rem' }}>Try adjusting your search or clearing the active filters.</p>
              <button onClick={clearFilters} style={{ marginTop: '0.75rem', padding: '6px 16px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg-1)', color: 'var(--text-300)', fontSize: '0.82rem', cursor: 'pointer', fontFamily: 'inherit' }}>Clear filters</button>
            </motion.div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Identity Alias</Th>
                  <Th>Email Anchor</Th>
                  <Th>MFA State</Th>
                  <Th>Access Tier</Th>
                  <Th>Course Access</Th>
                  <Th>Course Progress</Th>
                  <Th>Network Status</Th>
                  <Th>Provisioned</Th>
                  <Th style={{ textAlign: 'right' }}>Controls</Th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isMfaLocked = u.mfaLockoutUntil && new Date(u.mfaLockoutUntil).getTime() > Date.now();
                  const isResetLocked = !!u.passwordResetPendingUnlock;
                  const isLocked = isMfaLocked || isResetLocked;
                  const isSelf = u._id === currentUserId; // FIX #5
                  const rowBusy = busy(`toggle-${u._id}`) || busy(`mfa-${u._id}`) || busy(`lockout-${u._id}`) || busy(`reset-unlock-${u._id}`);

                  return (
                    <tr
                      key={u._id}
                      style={{ opacity: rowBusy ? 0.5 : 1, transition: 'opacity 0.2s' }}
                    >
                      <Td style={{ fontWeight: 600, color: 'var(--text-100)' }}>
                        <button
                          onClick={() => setSelectedProfileUserId(u._id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: 'var(--text-100)',
                            fontWeight: 600,
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontFamily: 'inherit',
                            fontSize: 'inherit',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                          }}
                          title="View user profile & course access"
                          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--accent-cyan)')}
                          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-100)')}
                        >
                          <span>{u.username}</span>
                          <span style={{ fontSize: '0.75rem', opacity: 0.6 }}>↗</span>
                        </button>
                        {/* FIX #5 – mark own row so admin knows which one not to click */}
                        {isSelf && (
                          <span style={{ marginLeft: '0.4rem', fontSize: '0.7rem', color: 'var(--text-400)', fontWeight: 400 }}>
                            (you)
                          </span>
                        )}
                      </Td>
                      <Td style={{ color: 'var(--text-300)' }}>{u.email}</Td>
                      <Td>
                        <span className="badge" style={{ background: 'transparent', border: '1px solid var(--border)', padding: '2px 6px', fontSize: '0.75rem', color: u.twoFactorEnabled ? 'var(--success)' : 'var(--text-400)' }}>
                          {u.twoFactorEnabled ? 'Secured' : 'Vulnerable'}
                        </span>
                      </Td>
                      <Td>
                        <Badge variant={u.role === 'admin' ? 'admin' : 'user'}>{u.role}</Badge>
                      </Td>
                      <Td>
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {u.role === 'admin' ? (
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-400)', fontFamily: 'var(--font-mono)' }}>Full Academy</span>
                          ) : (
                            <>
                              {u.enrolledCourses?.includes('windows') && (
                                <span
                                  style={{
                                    fontSize: '0.68rem',
                                    padding: '2px 7px',
                                    borderRadius: 'var(--r-full)',
                                    fontFamily: 'var(--font-mono)',
                                    fontWeight: 600,
                                    background: 'rgba(6, 182, 212, 0.12)',
                                    color: 'var(--accent-cyan)',
                                    border: '1px solid rgba(6, 182, 212, 0.3)',
                                  }}
                                >
                                  🪟 Windows
                                </span>
                              )}
                              {u.enrolledCourses?.includes('android') && (
                                <span
                                  style={{
                                    fontSize: '0.68rem',
                                    padding: '2px 7px',
                                    borderRadius: 'var(--r-full)',
                                    fontFamily: 'var(--font-mono)',
                                    fontWeight: 600,
                                    background: 'rgba(16, 185, 129, 0.12)',
                                    color: '#10b981',
                                    border: '1px solid rgba(16, 185, 129, 0.3)',
                                  }}
                                >
                                  🤖 Android
                                </span>
                              )}
                              {(!u.enrolledCourses || u.enrolledCourses.length === 0) && (
                                <span style={{ fontSize: '0.72rem', color: 'var(--text-500)', fontStyle: 'italic' }}>None</span>
                              )}
                            </>
                          )}
                        </div>
                      </Td>
                      <Td>
                        {u.role !== 'admin' ? (
                          <div style={{ minWidth: '100px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--text-400)', marginBottom: '4px', fontFamily: 'var(--font-mono)' }}>
                              <span>{totalCardsCount > 0 ? Math.round(((u.completedCards?.length || 0) / totalCardsCount) * 100) : 0}%</span>
                              <span>{u.completedCards?.length || 0}/{totalCardsCount}</span>
                            </div>
                            <div style={{ width: '100%', height: '4px', background: 'var(--bg-2)', borderRadius: '2px', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${totalCardsCount > 0 ? ((u.completedCards?.length || 0) / totalCardsCount) * 100 : 0}%`,
                                  height: '100%',
                                  background: (u.completedCards?.length || 0) >= totalCardsCount && totalCardsCount > 0 ? 'var(--success)' : 'var(--accent-primary)',
                                  transition: 'width 0.3s ease'
                                }}
                              />
                            </div>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-500)', fontStyle: 'italic' }}>N/A (Admin)</span>
                        )}
                      </Td>
                      <Td>
                        <span style={{ display: 'inline-flex', alignItems: 'center' }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', marginRight: 6, background: !u.isActive ? 'var(--accent-primary)' : isLocked ? '#f59e0b' : 'var(--success)' }} />
                          <span style={{ color: !u.isActive ? 'var(--accent-primary)' : isLocked ? '#f59e0b' : 'var(--success)', fontSize: '0.85rem' }}>
                            {!u.isActive ? 'Offline' : isResetLocked ? 'Password Reset — Locked' : isMfaLocked ? 'MFA Locked' : 'Active'}
                          </span>
                        </span>
                      </Td>
                      {/* FIX #10 – safe date */}
                      <Td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-400)' }}>
                        {safeDate(u.createdAt)}
                      </Td>
                      <Td>
                        <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <Button
                            variant="secondary" size="sm"
                            onClick={() => setSelectedProfileUserId(u._id)}
                            title="View user profile and course enrollment details" style={{ padding: '0.35rem', minWidth: 30 }}
                          >
                             <Eye size={14} />
                          </Button>
                          {u.role !== 'admin' && <Button variant="secondary" size="sm" onClick={() => openPermissions(u)} title="Set sidebar access" style={{ padding: '0.35rem', minWidth: 30 }}><Shield size={14} /></Button>}
                          {isMfaLocked && (
                            <Button
                              variant="secondary" size="sm"
                              disabled={busy(`lockout-${u._id}`)}  // FIX #1
                              onClick={() => clearLockout(u._id)}
                              title="Clear MFA Lockout" style={{ padding: '0.35rem', minWidth: 30 }}
                            >
                              {busy(`lockout-${u._id}`) ? '…' : <Unlock size={14} />}
                            </Button>
                          )}
                          {isResetLocked && (
                            <Button
                              variant="secondary" size="sm"
                              disabled={busy(`reset-unlock-${u._id}`)}
                              onClick={() => unlockAfterPasswordReset(u._id)}
                              title="Unlock after confirming the student’s registered email"
                              style={{ padding: '0.35rem', minWidth: 30 }}
                            >
                              {busy(`reset-unlock-${u._id}`) ? '…' : <Unlock size={14} />}
                            </Button>
                          )}
                          {u.twoFactorEnabled && (
                            <Button
                              variant="secondary" size="sm"
                              disabled={isSelf || busy(`mfa-${u._id}`)} // FIX #1 + #5
                              onClick={() => resetUserMfa(u._id)}
                              title={isSelf ? 'Use account settings to manage your own MFA' : 'Strip MFA binding'} style={{ padding: '0.35rem', minWidth: 30 }}
                            >
                              {busy(`mfa-${u._id}`) ? '…' : <Shield size={14} />}
                            </Button>
                          )}
                          <Button
                            variant={u.isActive ? 'danger' : 'secondary'} size="sm"
                            disabled={isSelf || busy(`toggle-${u._id}`)} // FIX #1 + #5
                            onClick={() => toggleUserActive(u._id, u.isActive)}
                            title={isSelf ? 'You cannot lock your own account' : u.isActive ? 'Lock user' : 'Unlock user'} style={{ padding: '0.35rem', minWidth: 30 }}
                          >
                            {busy(`toggle-${u._id}`) ? '…' : (u.isActive ? <Lock size={14} /> : <Unlock size={14} />)}
                          </Button>
                          <Button
                            variant="danger" size="sm"
                            disabled={isSelf}                            // FIX #5
                            onClick={() => handleDeleteRequest(u._id, 'user')}
                            title={isSelf ? 'You cannot purge your own account' : 'Permanently delete user'} style={{ padding: '0.35rem', minWidth: 30 }}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
        )}

      </div>

      {selectedProfileUserId && (
        <AdminUserProfileModal
          userId={selectedProfileUserId}
          onClose={() => setSelectedProfileUserId(null)}
          authFetch={authFetch}
          toast={toast}
          onUserUpdated={fetchUsers}
        />
      )}
      {permissionUserId && <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,.65)', display: 'grid', placeItems: 'center', padding: 16 }}><div style={{ width: 'min(440px, 100%)', background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 12, padding: 24 }}><h2>Student sidebar access</h2><p>Choose which sections this student can open. Course assignment still controls which Windows or Android content they can access.</p>{permissionOptions.map(([key, label]) => <label key={key} style={{ display: 'flex', gap: 10, padding: '8px 0', alignItems: 'center' }}><input type="checkbox" checked={permissionValues.includes(key)} onChange={e => setPermissionValues(curr => e.target.checked ? [...curr, key] : curr.filter(item => item !== key))} />{label}</label>)}<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}><Button variant="secondary" onClick={() => setPermissionUserId(null)}>Cancel</Button><Button onClick={savePermissions}>Save access</Button></div></div></div>}
    </>
  );
}

// ---------------------------------------------------------------------------
// FIX #11 – PropTypes
// ---------------------------------------------------------------------------
AdminUsersTab.propTypes = {
  authFetch: PropTypes.func.isRequired,
  toast: PropTypes.shape({
    success: PropTypes.func.isRequired,
    error: PropTypes.func.isRequired,
  }).isRequired,
  users: PropTypes.arrayOf(
    PropTypes.shape({
      _id: PropTypes.string.isRequired,
      username: PropTypes.string,
      email: PropTypes.string,
      role: PropTypes.string,
      isActive: PropTypes.bool,
      passwordResetPendingUnlock: PropTypes.bool,
      twoFactorEnabled: PropTypes.bool,
      mfaLockoutUntil: PropTypes.string,
      createdAt: PropTypes.string,
    })
  ),
  usersLoading: PropTypes.bool,
  fetchUsers: PropTypes.func.isRequired,
  onDeleteRequest: PropTypes.func.isRequired,
  currentUserId: PropTypes.string.isRequired,
  totalCardsCount: PropTypes.number,
};

AdminUsersTab.defaultProps = {
  users: [],     // FIX #2 – never undefined
  usersLoading: false,
  totalCardsCount: 0,
};
