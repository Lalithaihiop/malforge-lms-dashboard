import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';

// ── Helpers ──────────────────────────────────────────────────────────────────
function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function timeAgo(dateStr) {
  if (!dateStr) return '—';
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function getSeverity(action) {
  const danger = ['AUTHORIZATION_FAILED', 'ACCESS_DENIED', 'USER_DELETED', 'ALL_SESSIONS_INVALIDATED', 'SESSIONS_INVALIDATED'];
  const warning = ['LOGIN_FAILED', 'PASSWORD_RESET', 'USER_DEACTIVATED', 'MFA_RESET'];
  const success = ['LOGIN_SUCCESS', 'USER_ACTIVATED', 'MFA_LOCKOUT_CLEARED', 'USER_CREATED'];
  if (danger.includes(action)) return { color: 'var(--accent-primary)', bg: 'rgba(239,68,68,0.1)', dot: '#ef4444' };
  if (warning.includes(action)) return { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', dot: '#f59e0b' };
  if (success.includes(action)) return { color: 'var(--success)', bg: 'rgba(16,185,129,0.1)', dot: '#10b981' };
  return { color: 'var(--text-300)', bg: 'var(--bg-2)', dot: 'var(--text-500)' };
}

// ── Stat Card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, sub, icon, accent, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4, transition: { duration: 0.2 } }}
      transition={{ duration: 0.45, delay, ease: 'easeOut' }}
      style={{
        background: '#ffffff',
        border: `1px solid ${accent ? `${accent}44` : '#e8edf4'}`,
        borderRadius: '14px',
        padding: '1.5rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        cursor: 'default',
      }}
    >
      {/* Glow orb */}
      <div style={{
        position: 'absolute', top: -25, right: -25, width: 90, height: 90,
        background: accent || 'var(--accent-cyan)',
        filter: 'blur(55px)', opacity: 0.08, pointerEvents: 'none',
        borderRadius: '50%',
      }} />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {label}
        </span>
        <div style={{
          width: 38, height: 38, borderRadius: 'var(--r-md)',
          background: 'rgba(255,255,255,0.03)', border: `1px solid ${accent || 'var(--border)'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.15rem',
          boxShadow: `0 0 12px ${accent ? accent + '22' : 'transparent'}`,
        }}>
          {icon}
        </div>
      </div>

      <div style={{ fontSize: '2.25rem', fontWeight: 800, color: 'var(--text-100)', fontFamily: 'var(--font-mono)', letterSpacing: '-0.04em', lineHeight: 1 }}>
        {value ?? '—'}
      </div>

      {sub && (
        <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span>{sub}</span>
        </div>
      )}
    </motion.div>
  );
}

// ── Mini Progress Bar ─────────────────────────────────────────────────────────
function MiniBar({ value, total, color }) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <div style={{ flex: 1, height: 4, background: 'var(--bg-2)', borderRadius: 2, overflow: 'hidden' }}>
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: 'easeOut', delay: 0.3 }}
          style={{ height: '100%', background: color || 'var(--accent-primary)', borderRadius: 2 }}
        />
      </div>
      <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', fontFamily: 'var(--font-mono)', minWidth: '2.5rem', textAlign: 'right' }}>{pct}%</span>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function AdminOverviewTab({ authFetch, toast, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/admin/overview');
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Failed to fetch overview');
      setData(json);
      setLastRefresh(new Date());
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [authFetch, toast]);

  useEffect(() => { fetchOverview(); }, [fetchOverview]);

  if (loading) {
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        {[...Array(6)].map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 140, borderRadius: 'var(--r-xl)' }} />
        ))}
      </div>
    );
  }

  if (!data) return null;

  const { users, cards, repos, security, recentActivity } = data;
  const activeRatio = users.total > 0 ? users.active / users.total : 0;

  return (
    <div className="animate-fade-in">

      {/* ── Header bar ───────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem' }}>
        <div>
          <h2 style={{ fontSize: '1.25rem', color: 'var(--text-100)', fontWeight: 600, marginBottom: '0.2rem' }}>Platform Overview</h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-400)' }}>
            Last refreshed: {lastRefresh ? lastRefresh.toLocaleTimeString() : '—'}
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}
          onClick={fetchOverview}
          disabled={loading}
          style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            padding: '0.5rem 1rem', borderRadius: 'var(--r-md)', background: 'var(--bg-1)',
            border: '1px solid var(--border)', color: 'var(--text-200)', fontSize: '0.85rem',
            cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
          Refresh
        </motion.button>
      </div>

      {/* ── Stat Cards Grid ───────────────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <StatCard label="Total Users" value={users.total} sub={`+${users.newThisWeek} this week`} icon="👤" accent="rgba(6,182,212,0.4)" delay={0} />
        <StatCard label="Active Users" value={users.active} sub={`${Math.round(activeRatio * 100)}% of total`} icon="🟢" accent="rgba(16,185,129,0.4)" delay={0.06} />
        <StatCard label="Inactive / Pending" value={users.inactive} sub="Awaiting activation" icon="🔒" accent="rgba(239,68,68,0.4)" delay={0.12} />
        <StatCard label="Course Cards" value={cards.total} sub={`${cards.windows || 10} Win · ${cards.android || 11} Android`} icon="📇" accent="rgba(245,158,11,0.4)" delay={0.18} />
        <StatCard label="Repositories" value={repos.total} sub={`${repos.totalFiles} files total`} icon="📦" accent="rgba(139,92,246,0.4)" delay={0.24} />
        <StatCard label="Disk Usage" value={formatBytes(repos.totalSize)} sub="Local file storage" icon="💾" accent="rgba(6,182,212,0.3)" delay={0.3} />
      </div>

      {/* ── Multi-Course Distribution Banner ──────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2 }}
        style={{
          background: 'linear-gradient(135deg, rgba(24, 24, 27, 0.95), rgba(12, 12, 14, 0.98))',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-xl)',
          padding: '1.5rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span style={{ fontSize: '1.2rem' }}>🌐</span>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-100)', margin: 0 }}>
              Curricula Distribution &amp; Course Enrollment Ratios
            </h3>
          </div>
          <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-400)' }}>
            2 INDEPENDENT TRACKS
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
          {/* Windows Only */}
          <div style={{ background: 'var(--bg-1)', border: '1px solid rgba(6, 182, 212, 0.3)', borderRadius: 'var(--r-lg)', padding: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Windows Only</span>
              <span>🪟</span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
              {users.distribution?.windowsOnly ?? 0}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-500)' }}>{cards.windows || 10} published units</span>
          </div>

          {/* Android Only */}
          <div style={{ background: 'var(--bg-1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: 'var(--r-lg)', padding: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Android Only</span>
              <span>🤖</span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#10b981', fontFamily: 'var(--font-mono)' }}>
              {users.distribution?.androidOnly ?? 0}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-500)' }}>{cards.android || 11} published units</span>
          </div>

          {/* Dual Enrolled */}
          <div style={{ background: 'var(--bg-1)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: 'var(--r-lg)', padding: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Dual Enrolled</span>
              <span>⚡</span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#c084fc', fontFamily: 'var(--font-mono)' }}>
              {users.distribution?.bothCourses ?? 0}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-500)' }}>Full dual track access</span>
          </div>

          {/* Non-Enrolled */}
          <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Awaiting Track</span>
              <span>🔒</span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-400)', fontFamily: 'var(--font-mono)' }}>
              {users.distribution?.noneEnrolled ?? 0}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-500)' }}>Pending assignment</span>
          </div>
        </div>
      </motion.div>

      {/* ── Two-column lower section ──────────────────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>

        {/* ── Platform Health ──────────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.36 }}
          style={{ background: 'linear-gradient(145deg, var(--bg-1), var(--bg-0))', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', padding: '1.5rem' }}
        >
          <h3 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
            Platform Health
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-300)' }}>User Activation Rate</span>
                <span style={{ color: 'var(--text-100)', fontFamily: 'var(--font-mono)' }}>{users.active}/{users.total}</span>
              </div>
              <MiniBar value={users.active} total={users.total} color="var(--success)" />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                <span style={{ color: 'var(--text-300)' }}>Card Coverage (Repos Linked)</span>
                <span style={{ color: 'var(--text-100)', fontFamily: 'var(--font-mono)' }}>{repos.total}/{cards.total}</span>
              </div>
              <MiniBar value={repos.total} total={cards.total} color="var(--accent-cyan)" />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-300)' }}>Security Threats (30d)</span>
                <span style={{
                  fontFamily: 'var(--font-mono)', fontSize: '0.82rem', fontWeight: 600,
                  color: security.dangerEvents30d > 0 ? 'var(--accent-primary)' : 'var(--success)',
                  background: security.dangerEvents30d > 0 ? 'var(--accent-primary-dim)' : 'var(--success-dim)',
                  padding: '2px 8px', borderRadius: 'var(--r-full)',
                }}>
                  {security.dangerEvents30d} critical
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-300)' }}>Security Warnings (30d)</span>
                <span style={{
                  fontFamily: 'var(--font-mono)', fontSize: '0.82rem', fontWeight: 600,
                  color: security.warningEvents30d > 0 ? '#f59e0b' : 'var(--success)',
                  background: security.warningEvents30d > 0 ? 'rgba(245,158,11,0.1)' : 'var(--success-dim)',
                  padding: '2px 8px', borderRadius: 'var(--r-full)',
                }}>
                  {security.warningEvents30d} warnings
                </span>
              </div>
            </div>
          </div>
        </motion.div>

        {/* ── Recent Activity Feed ──────────────────────────────────────────────── */}
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.42 }}
          style={{ background: 'linear-gradient(145deg, var(--bg-1), var(--bg-0))', border: '1px solid var(--border)', borderRadius: 'var(--r-xl)', padding: '1.5rem' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-100)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
              Recent Activity
            </h3>
            <button
              onClick={() => onNavigate && onNavigate('audit')}
              style={{ fontSize: '0.78rem', color: 'var(--accent-cyan)', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: '2px 6px' }}
            >
              View all →
            </button>
          </div>

          {recentActivity.length === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--text-500)', fontSize: '0.85rem', padding: '2rem 0' }}>No recent events</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {recentActivity.map((log, i) => {
                const sev = getSeverity(log.action);
                return (
                  <motion.div
                    key={log._id || i}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.45 + i * 0.06 }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '0.75rem',
                      padding: '0.6rem 0.75rem', borderRadius: 'var(--r-md)',
                      background: sev.bg, border: `1px solid ${sev.color}22`,
                    }}
                  >
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: sev.dot, flexShrink: 0 }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 600, color: sev.color, fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {log.action}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-400)' }}>
                        {log.actorName || 'system'}{log.target ? ` → ${log.target}` : ''}
                      </div>
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-500)', fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                      {timeAgo(log.createdAt)}
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>

      {/* ── Quick Actions ─────────────────────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: 0.5 }}
        style={{
          marginTop: '1.5rem',
          background: '#ffffff',
          border: '1px solid #e8edf4', borderRadius: '14px',
          padding: '1.5rem',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#18243a', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Administrative Shortcuts
          </h3>
          <span style={{ fontSize: '0.75rem', color: '#8490a3', fontFamily: 'var(--font-mono)' }}>FAST JUMP</span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
          {[
            { label: 'Identity Registry', desc: 'Inspect user profiles & grant tracks', tab: 'users', icon: '👤', color: 'var(--accent-cyan)' },
            { label: 'Curriculum Cards', desc: 'Author offensive modules & projects', tab: 'cards', icon: '📇', color: '#f59e0b' },
            { label: 'Source Repositories', desc: 'Manage private Git codebases', tab: 'repos', icon: '📦', color: '#a78bfa' },
            { label: 'Audit Security Stream', desc: 'Review telemetry & access events', tab: 'audit', icon: '🛡️', color: 'var(--accent-primary)' },
          ].map(({ label, desc, tab, icon, color }) => (
            <motion.button
              key={tab}
              whileHover={{ y: -3, scale: 1.01, borderColor: color }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onNavigate && onNavigate(tab)}
              style={{
                display: 'flex', alignItems: 'flex-start', gap: '0.85rem',
                padding: '1rem 1.15rem', borderRadius: 'var(--r-lg)',
                background: '#f7f9fc', border: '1px solid #e8edf4',
                color: '#18243a', cursor: 'pointer',
                fontFamily: 'inherit', textAlign: 'left',
                transition: 'all 0.2s ease',
                position: 'relative', overflow: 'hidden',
              }}
            >
              <div style={{
                width: 38, height: 38, borderRadius: 'var(--r-md)',
                background: 'var(--bg-2)', border: `1px solid ${color}44`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '1.2rem', flexShrink: 0,
              }}>
                {icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.2rem' }}>
                  {label}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', lineHeight: 1.4 }}>
                  {desc}
                </div>
              </div>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
