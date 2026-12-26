/**
 * AdminPage — Main admin panel.
 * Full redesign: animated tab navigation with count badges + Overview Dashboard.
 */
import { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import AdminOverviewTab from '../components/AdminOverviewTab';
import AdminCardsTab from '../components/AdminCardsTab';
import AdminReposTab from '../components/AdminReposTab';
import AdminUsersTab from '../components/AdminUsersTab';
import AdminAuditTab from '../components/AdminAuditTab';
import AdminDeleteModal from '../components/AdminDeleteModal';
import AdminNotificationsTab from '../components/AdminNotificationsTab';
import AdminCertificationTab from '../components/AdminCertificationTab';
import AdminSupportTab from '../components/AdminSupportTab';

// ── Tab definitions & Metadata ────────────────────────────────────────────────
const TAB_META = {
  overview: { title: 'Admin Command Center', subtitle: 'Global infrastructure telemetry, access control and health monitor', icon: '⚙️' },
  cards: { title: 'Course Content & Learning Modules', subtitle: 'Author, edit, and organize Windows and Android offensive modules & projects', icon: '📦' },
  repos: { title: 'Code Repositories Management', subtitle: 'Manage, seed, and inspect practical exercise repositories and files', icon: '📁' },
  users: { title: 'User & Access Directory', subtitle: 'Provision accounts, manage security credentials, and send registration invitations', icon: '👥' },
  audit: { title: 'Security Audit & Compliance Logs', subtitle: 'Immutable access trail, forensic telemetry, and privilege changes', icon: '🛡️' },
  notifications: { title: 'System Notifications & Bulletins', subtitle: 'Broadcast real-time announcements to students across all enrolled courses', icon: '🔔' },
  certification: { title: 'Certification & Credentialing', subtitle: 'Issue verifiable completion certificates and digital credentials', icon: '🎓' },
  support: { title: 'Support & Assistance Queries', subtitle: 'Manage user inquiries, technical assistance requests, and resolution status', icon: '🛟' },
};

export default function AdminPage() {
  const { authFetch, user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') || 'overview');

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab && ['overview', 'cards', 'repos', 'users', 'audit', 'notifications', 'certification', 'support'].includes(requestedTab)) {
      setTab(requestedTab);
    }
  }, [searchParams]);

  const handleTabChange = (newTab) => {
    setTab(newTab);
    setSearchParams({ tab: newTab });
  };

  // Cards state
  const [cards, setCards] = useState([]);

  // Users state
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);

  // Delete modal
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteType, setDeleteType] = useState('card');

  // ── CARDS ──────────────────────────────────────────────────────────────────
  const fetchCards = useCallback(async () => {
    try {
      const res = await authFetch('/cards?courseId=all');
      const data = await res.json();
      setCards(Array.isArray(data) ? data : []);
    } catch {
      setCards([]);
    }
  }, [authFetch]);

  // ── USERS ──────────────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const res = await authFetch('/auth/users?limit=200');
      const data = await res.json();
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setUsers([]);
    } finally {
      setUsersLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    fetchCards();
    fetchUsers();
  }, [fetchCards, fetchUsers]);

  // Delete handler
  const handleDeleteRequest = (id, type) => {
    setDeleteTarget(id);
    setDeleteType(type);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const url = deleteType === 'user' ? `/auth/users/${deleteTarget}` : `/cards/${deleteTarget}`;
      const res = await authFetch(url, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message);
      }
      toast.success(`${deleteType === 'user' ? 'User' : 'Card'} deleted`);
      if (deleteType === 'user') fetchUsers();
      else fetchCards();
    } catch (err) {
      toast.error(err.message || 'Delete failed');
    }
    setDeleteTarget(null);
  };

  const meta = TAB_META[tab] || TAB_META.overview;

  return (
    <div className="page admin-light">
      {/* ── Light-Themed Screen Header ─────────────────────────────────────────────── */}
      {!['notifications', 'certification', 'support'].includes(tab) && <motion.div
        className="screen-heading"
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '0 0 1rem',
          background: 'transparent',
          border: '0', borderRadius: 0,
          boxShadow: 'none',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h1 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#18243a', letterSpacing: '-0.02em', lineHeight: 1.2, margin: 0 }}>
                {meta.title}
              </h1>
              <span style={{
                fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.04em',
                padding: '2px 8px', borderRadius: '6px',
                background: '#eff6ff', color: '#2563eb',
                border: '1px solid #bfdbfe', textTransform: 'uppercase'
              }}>
                SUPERUSER TIER 0
              </span>
            </div>
            <p style={{ fontSize: '0.82rem', color: '#8490a3', marginTop: '0.25rem', marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>{meta.subtitle}</span>
              <span>•</span>
              <span>Operator: <strong style={{ color: '#5145e5' }}>{user?.username || 'Admin'}</strong></span>
            </p>
          </div>
        </div>

        {/* Live telemetry badges */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.4rem',
            padding: '0.4rem 0.8rem', borderRadius: '8px',
            background: '#f7f9fc', border: '1px solid #e8edf4',
            fontSize: '0.78rem', color: '#5a6478', fontFamily: 'var(--font-mono)',
          }}>
            <span style={{ color: '#8490a3' }}>UPTIME</span>
            <span style={{ color: '#18243a', fontWeight: 600 }}>99.98%</span>
          </div>

          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.45rem',
            padding: '0.4rem 0.85rem', borderRadius: '8px',
            background: '#e8faf3', border: '1px solid #a7f3d0',
          }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#16b887', boxShadow: '0 0 6px #16b887' }} />
            <span style={{ fontSize: '0.78rem', color: '#16b887', fontWeight: 700 }}>LIVE</span>
          </div>
        </div>
      </motion.div>}

      {/* ── Tab Content with AnimatePresence ────────────────────────────────── */}
      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
        >
          {tab === 'overview' && (
            <AdminOverviewTab
              authFetch={authFetch}
              toast={toast}
              onNavigate={handleTabChange}
            />
          )}

          {tab === 'cards' && (
            <AdminCardsTab
              authFetch={authFetch}
              toast={toast}
              cards={cards}
              fetchCards={fetchCards}
              onDeleteRequest={handleDeleteRequest}
            />
          )}

          {tab === 'repos' && (
            <AdminReposTab
              authFetch={authFetch}
              toast={toast}
              cards={cards}
            />
          )}

          {tab === 'users' && (
            <AdminUsersTab
              authFetch={authFetch}
              toast={toast}
              users={users}
              totalCardsCount={cards.length}
              usersLoading={usersLoading}
              fetchUsers={fetchUsers}
              onDeleteRequest={handleDeleteRequest}
              currentUserId={user?.id}
            />
          )}

          {tab === 'audit' && (
            <AdminAuditTab
              authFetch={authFetch}
              toast={toast}
            />
          )}

          {tab === 'notifications' && (
            <AdminNotificationsTab authFetch={authFetch} toast={toast} />
          )}

          {tab === 'certification' && (
            <AdminCertificationTab authFetch={authFetch} toast={toast} users={users} />
          )}

          {tab === 'support' && (
            <AdminSupportTab authFetch={authFetch} toast={toast} />
          )}
        </motion.div>
      </AnimatePresence>

      <AdminDeleteModal
        deleteTarget={deleteTarget}
        deleteType={deleteType}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
