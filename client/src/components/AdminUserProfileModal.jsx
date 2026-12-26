import { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { Input, Select } from './ui/Input';

const AVAILABLE_COURSE_CATALOG = [
  {
    trackId: 'AND-OFFSEC-01',
    courseId: 'android',
    title: 'Android Offensive Security Development',
    description: 'Dynamic Frida hooking, Binder IPC attack surfaces, native ARM64 shellcoding, and rootkit evasion.',
    level: 'Intermediate/Advanced',
  },
  {
    trackId: 'WIN-OFFSEC-01',
    courseId: 'windows',
    title: 'Windows Offensive Security & Malware Engineering',
    description: 'Core curriculum covering Windows Internals, Privilege Escalation, Active Directory Attacks, and Weaponization.',
    level: 'Intermediate',
  },
  {
    trackId: 'WIN-EVASION-02',
    courseId: 'windows',
    title: 'Advanced Defense Evasion & Kernel Internals',
    description: 'Deep dive into EDR bypass, API unhooking, direct syscalls, and driver-level rootkit concepts.',
    level: 'Advanced',
  },
  {
    trackId: 'WIN-ADEXPLOIT-03',
    courseId: 'windows',
    title: 'Enterprise Active Directory Exploitation',
    description: 'Kerberoasting, AS-REP roasting, DCSync, Shadow Credentials, and golden ticket domain dominance.',
    level: 'Advanced',
  },
  {
    trackId: 'WIN-DEV-04',
    courseId: 'windows',
    title: 'Offensive Tooling & Payload Development',
    description: 'C/C++ and C# stealth weaponization, process injection frameworks, and in-memory execution.',
    level: 'Expert',
  },
];

export default function AdminUserProfileModal({
  userId,
  onClose,
  authFetch,
  toast,
  onUserUpdated,
}) {
  const [modalTab, setModalTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingCourse, setSavingCourse] = useState(false);
  const [mfaActionLoading, setMfaActionLoading] = useState('');

  const [userData, setUserData] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [courseStats, setCourseStats] = useState(null);
  const [adminNotes, setAdminNotes] = useState('');

  // Course Access Management State
  const [selectedTrackToAdd, setSelectedTrackToAdd] = useState('WIN-EVASION-02');

  const fetchUserProfile = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const res = await authFetch(`/profile/user/${userId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch user profile');

      setUserData(data.user);
      setProfileData(data.profile);
      setCourseStats(data.courseStats);
      setAdminNotes(data.user?.adminNotes || '');
    } catch (err) {
      toast.error(err.message || 'Error loading user profile');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [authFetch, onClose, toast, userId]);

  useEffect(() => {
    fetchUserProfile();
  }, [fetchUserProfile]);

  // Save Admin Notes
  const handleSaveAdminNotes = async () => {
    setSavingNotes(true);
    try {
      const res = await authFetch(`/profile/user/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ adminNotes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to save admin notes');
      toast.success('Admin notes saved');
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      toast.error(err.message || 'Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  // Add / Grant Course Access
  const handleGrantCourseAccess = async () => {
    const trackTemplate = AVAILABLE_COURSE_CATALOG.find((t) => t.trackId === selectedTrackToAdd);
    if (!trackTemplate) return;

    // Check if already enrolled
    const currentTracks = profileData?.enrolledTracks || [];
    if (currentTracks.some((t) => t.trackId === selectedTrackToAdd)) {
      toast.info('User is already enrolled in this course track');
      return;
    }

    const updatedTracks = [
      ...currentTracks,
      {
        trackId: trackTemplate.trackId,
        courseId: trackTemplate.courseId || 'windows',
        title: trackTemplate.title,
        description: trackTemplate.description,
        level: trackTemplate.level,
        status: 'Active',
        enrolledAt: new Date(),
      },
    ];

    setSavingCourse(true);
    try {
      const res = await authFetch(`/profile/user/${userId}/courses`, {
        method: 'PATCH',
        body: JSON.stringify({ enrolledTracks: updatedTracks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to grant course access');

      setProfileData((prev) => ({ ...prev, enrolledTracks: data.enrolledTracks }));
      toast.success(`Granted access to ${trackTemplate.title}`);
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      toast.error(err.message || 'Failed to grant access');
    } finally {
      setSavingCourse(false);
    }
  };

  // Modify Course Access Status (Active, Paused, Completed)
  const handleUpdateCourseStatus = async (trackId, newStatus) => {
    const currentTracks = profileData?.enrolledTracks || [];
    const updatedTracks = currentTracks.map((t) =>
      t.trackId === trackId ? { ...t, status: newStatus } : t
    );

    setSavingCourse(true);
    try {
      const res = await authFetch(`/profile/user/${userId}/courses`, {
        method: 'PATCH',
        body: JSON.stringify({ enrolledTracks: updatedTracks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to update course status');

      setProfileData((prev) => ({ ...prev, enrolledTracks: data.enrolledTracks }));
      toast.success(`Track status set to ${newStatus}`);
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      toast.error(err.message || 'Failed to update track status');
    } finally {
      setSavingCourse(false);
    }
  };

  // Revoke Course Access
  const handleRevokeCourseAccess = async (trackId) => {
    const currentTracks = profileData?.enrolledTracks || [];
    const updatedTracks = currentTracks.filter((t) => t.trackId !== trackId);

    setSavingCourse(true);
    try {
      const res = await authFetch(`/profile/user/${userId}/courses`, {
        method: 'PATCH',
        body: JSON.stringify({ enrolledTracks: updatedTracks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to revoke course access');

      setProfileData((prev) => ({ ...prev, enrolledTracks: data.enrolledTracks }));
      toast.success('Course track access revoked');
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      toast.error(err.message || 'Failed to revoke access');
    } finally {
      setSavingCourse(false);
    }
  };

  // ── Admin MFA Actions ────────────────────────────────────
  const handleResetMfa = async () => {
    if (!window.confirm(`Reset MFA for ${userData?.username}? Their current authenticator binding will be destroyed and they must re-enroll on next login. All active sessions will be invalidated.`)) return;
    setMfaActionLoading('reset');
    try {
      const res = await authFetch(`/auth/users/${userId}/reset-mfa`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to reset MFA');
      toast.success(`MFA reset for ${userData?.username}. They must re-enroll on next login.`);
      setUserData((prev) => ({ ...prev, twoFactorEnabled: false, mfaFailedAttempts: 0, mfaLockoutUntil: null }));
      if (onUserUpdated) onUserUpdated();
    } catch (err) {
      toast.error(err.message || 'Failed to reset MFA');
    } finally {
      setMfaActionLoading('');
    }
  };

  const handleClearLockout = async () => {
    setMfaActionLoading('lockout');
    try {
      const res = await authFetch(`/auth/users/${userId}/clear-lockout`, { method: 'PATCH' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to clear lockout');
      toast.success(`MFA lockout cleared for ${userData?.username}.`);
      setUserData((prev) => ({ ...prev, mfaFailedAttempts: 0, mfaLockoutUntil: null }));
    } catch (err) {
      toast.error(err.message || 'Failed to clear lockout');
    } finally {
      setMfaActionLoading('');
    }
  };

  const handleInvalidateSessions = async () => {
    if (!window.confirm(`Force-logout ${userData?.username} from all devices? They will need to log in again.`)) return;
    setMfaActionLoading('sessions');
    try {
      const res = await authFetch(`/auth/users/${userId}/invalidate-sessions`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to invalidate sessions');
      toast.success(`All sessions invalidated for ${userData?.username}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to invalidate sessions');
    } finally {
      setMfaActionLoading('');
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString();
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? '—' : d.toLocaleString();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 16 }}
        transition={{ duration: 0.25 }}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: 'var(--bg-0)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--r-xl)',
          width: '100%',
          maxWidth: '960px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-modal)',
        }}
      >
        {/* ── MODAL HEADER ────────────────────────────────────────────── */}
        <div
          style={{
            padding: '1.5rem 2rem',
            background: 'var(--bg-1)',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                background: 'var(--bg-2)',
                border: '2px solid var(--border)',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <img
                src={
                  profileData?.avatar ||
                  `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(userData?.username || 'user')}`
                }
                alt="Avatar"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-100)', margin: 0 }}>
                  {profileData?.fullName || userData?.username}
                </h2>
                <Badge variant={userData?.role === 'admin' ? 'admin' : 'neutral'}>
                  {userData?.role?.toUpperCase()}
                </Badge>
                <Badge variant={userData?.isActive ? 'success' : 'inactive'}>
                  {userData?.isActive ? 'ACTIVE' : 'INACTIVE'}
                </Badge>
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-400)', marginTop: '0.2rem' }}>
                @{userData?.username} &bull; {userData?.email} &bull; Member since {formatDate(userData?.createdAt)}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-400)',
              fontSize: '1.5rem',
              cursor: 'pointer',
              lineHeight: 1,
              padding: '0.5rem',
            }}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* ── MODAL TAB NAVIGATION ──────────────────────────────────── */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            padding: '0.75rem 2rem 0',
            background: 'var(--bg-1)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          {[
            { id: 'overview', label: '👤 Profile & Contact' },
            { id: 'courses', label: '🛡️ Course Access & Progression' },
            { id: 'admin', label: '⚙️ Account & Admin Controls' },
          ].map((tab) => {
            const isActive = modalTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setModalTab(tab.id)}
                style={{
                  padding: '0.6rem 1.2rem',
                  border: 'none',
                  borderBottom: isActive ? '2px solid var(--accent-primary)' : '2px solid transparent',
                  background: 'transparent',
                  color: isActive ? 'var(--text-100)' : 'var(--text-400)',
                  fontWeight: isActive ? 600 : 400,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ── MODAL BODY SCROLLABLE ─────────────────────────────────── */}
        <div style={{ padding: '2rem', overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '3rem' }}>
              <div className="spinner" style={{ margin: '0 auto 1rem' }} />
              <p style={{ color: 'var(--text-300)' }}>Loading complete user telemetry...</p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {/* ── TAB 1: PROFILE & CONTACT OVERVIEW ──────────────── */}
              {modalTab === 'overview' && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
                >
                  {/* Bio & Researcher Details */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                      Professional Headline &amp; Bio
                    </h3>
                    <p style={{ color: 'var(--accent-cyan)', fontSize: '0.9rem', fontWeight: 500, marginBottom: '0.5rem' }}>
                      {profileData?.headline || 'Offensive Security Researcher'}
                    </p>
                    <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', lineHeight: 1.6 }}>
                      {profileData?.bio || 'No biography provided by user.'}
                    </p>
                  </div>

                  {/* Contact Information Grid */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '1rem' }}>
                      Contact Channels &amp; Identifiers
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Email Anchor</span>
                        <div style={{ color: 'var(--text-100)', fontWeight: 500, marginTop: '0.15rem' }}>{userData?.email}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Phone</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.phone || '—'}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Location</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.location || '—'}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Organization</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.organization || '—'}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>GitHub</span>
                        <div style={{ color: 'var(--accent-cyan)', marginTop: '0.15rem' }}>
                          {profileData?.contact?.github ? `@${profileData.contact.github}` : '—'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>LinkedIn</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.linkedin || '—'}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Discord</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.discord || '—'}</div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Twitter / X</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>{profileData?.contact?.twitter || '—'}</div>
                      </div>
                    </div>
                  </div>

                  {/* Learning Preferences */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '1rem' }}>
                      LMS Learning Profile &amp; Preferences
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Focus Language</span>
                        <div style={{ color: 'var(--text-100)', fontWeight: 600, marginTop: '0.15rem' }}>
                          {profileData?.preferences?.preferredLanguage || 'C/C++'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Skill Level Assessment</span>
                        <div style={{ color: 'var(--text-100)', fontWeight: 600, marginTop: '0.15rem' }}>
                          {profileData?.preferences?.experienceLevel || 'Intermediate'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Security Alerts</span>
                        <div style={{ color: profileData?.preferences?.securityAlerts ? 'var(--success)' : 'var(--text-400)', marginTop: '0.15rem' }}>
                          {profileData?.preferences?.securityAlerts ? '✓ Enabled' : 'Disabled'}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ── TAB 2: COURSE ACCESS & PROGRESSION ─────────────── */}
              {modalTab === 'courses' && (
                <motion.div
                  key="courses"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
                >
                  {/* Per-Course Progression Breakdown */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
                    {/* Windows Course Card */}
                    <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.25rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-100)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>🪟</span> Windows Course
                        </span>
                        <span style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                          {courseStats?.windows?.progressPercentage ?? (courseStats?.progressPercentage || 0)}%
                        </span>
                      </div>
                      <div className="progress-bar-bg" style={{ height: '6px', marginBottom: '0.75rem' }}>
                        <div
                          className="progress-bar-fill"
                          style={{
                            width: `${courseStats?.windows?.progressPercentage ?? (courseStats?.progressPercentage || 0)}%`,
                            background: 'linear-gradient(90deg, var(--accent-cyan), #3b82f6)',
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-400)' }}>
                        <span>Completed: {courseStats?.windows?.completedTotal ?? 0}/{courseStats?.windows?.totalCards ?? 10}</span>
                        <span>Mods: {courseStats?.windows?.completedModules ?? 0}/{courseStats?.windows?.moduleCards ?? 5}</span>
                        <span>Prjs: {courseStats?.windows?.completedProjects ?? 0}/{courseStats?.windows?.projectCards ?? 5}</span>
                      </div>
                    </div>

                    {/* Android Course Card */}
                    <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.25rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-100)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span>🤖</span> Android Course
                        </span>
                        <span style={{ fontSize: '1rem', fontWeight: 700, color: '#10b981', fontFamily: 'var(--font-mono)' }}>
                          {courseStats?.android?.progressPercentage ?? 0}%
                        </span>
                      </div>
                      <div className="progress-bar-bg" style={{ height: '6px', marginBottom: '0.75rem' }}>
                        <div
                          className="progress-bar-fill"
                          style={{
                            width: `${courseStats?.android?.progressPercentage ?? 0}%`,
                            background: 'linear-gradient(90deg, #10b981, #06b6d4)',
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-400)' }}>
                        <span>Completed: {courseStats?.android?.completedTotal ?? 0}/{courseStats?.android?.totalCards ?? 11}</span>
                        <span>Mods: {courseStats?.android?.completedModules ?? 0}/{courseStats?.android?.moduleCards ?? 6}</span>
                        <span>Prjs: {courseStats?.android?.completedProjects ?? 0}/{courseStats?.android?.projectCards ?? 5}</span>
                      </div>
                    </div>
                  </div>

                  {/* Active Course Access List */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                      <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', margin: 0 }}>
                        Currently Accessible Courses &amp; Tracks ({profileData?.enrolledTracks?.length || 0})
                      </h3>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {profileData?.enrolledTracks?.map((track) => {
                        const isAndroid = track.courseId === 'android' || track.trackId?.startsWith('AND');
                        return (
                          <div
                            key={track.trackId}
                            style={{
                              background: 'var(--bg-2)',
                              border: '1px solid var(--border)',
                              borderRadius: 'var(--r-md)',
                              padding: '1rem',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '1rem',
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                <span
                                  style={{
                                    fontSize: '0.68rem',
                                    padding: '1px 6px',
                                    borderRadius: 'var(--r-full)',
                                    fontFamily: 'var(--font-mono)',
                                    fontWeight: 600,
                                    background: isAndroid ? 'rgba(16, 185, 129, 0.12)' : 'rgba(6, 182, 212, 0.12)',
                                    color: isAndroid ? '#10b981' : 'var(--accent-cyan)',
                                    border: `1px solid ${isAndroid ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`,
                                  }}
                                >
                                  {isAndroid ? '🤖 Android' : '🪟 Windows'}
                                </span>
                                <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-400)' }}>
                                  {track.trackId}
                                </span>
                                <strong style={{ color: 'var(--text-100)', fontSize: '0.95rem' }}>{track.title}</strong>
                                <Badge variant={track.status === 'Active' ? 'active' : track.status === 'Completed' ? 'success' : 'inactive'}>
                                  {track.status}
                                </Badge>
                              </div>
                              <p style={{ color: 'var(--text-400)', fontSize: '0.8rem', margin: '0.25rem 0 0' }}>
                                Enrolled: {formatDate(track.enrolledAt)} &bull; Level: {track.level || 'Intermediate'}
                              </p>
                            </div>

                            {/* Track Management Controls */}
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                              {track.status === 'Active' ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={savingCourse}
                                  onClick={() => handleUpdateCourseStatus(track.trackId, 'Paused')}
                                  title="Temporarily freeze access"
                                >
                                  Pause
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={savingCourse}
                                  onClick={() => handleUpdateCourseStatus(track.trackId, 'Active')}
                                  title="Reactivate access"
                                >
                                  Activate
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={savingCourse}
                                onClick={() => handleRevokeCourseAccess(track.trackId)}
                                title="Revoke course access"
                              >
                                Revoke
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Grant New Track Access Form */}
                    <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border)', display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: '260px' }}>
                        <Select
                          label="Grant Access to New Track"
                          value={selectedTrackToAdd}
                          onChange={(e) => setSelectedTrackToAdd(e.target.value)}
                          options={AVAILABLE_COURSE_CATALOG.map((c) => ({
                            value: c.trackId,
                            label: `${c.title} (${c.level})`,
                          }))}
                        />
                      </div>
                      <Button
                        variant="primary"
                        loading={savingCourse}
                        onClick={handleGrantCourseAccess}
                        style={{ height: '38px', alignSelf: 'flex-end' }}
                      >
                        + Grant Course Access
                      </Button>
                    </div>
                  </div>

                  {/* Completed Module Cards Breakdown */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '0.75rem' }}>
                      Completed Learning Cards &amp; Lab Submissions ({courseStats?.completedCards?.length || 0})
                    </h3>
                    {courseStats?.completedCards?.length === 0 ? (
                      <p style={{ color: 'var(--text-400)', fontSize: '0.85rem' }}>Student has not completed any modules or projects yet.</p>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
                        {courseStats?.completedCards?.map((c) => (
                          <div key={c._id} style={{ background: 'var(--bg-2)', padding: '0.75rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--accent-cyan)' }}>
                              <span>{c.serialNumber}</span>
                              <span>{c.complexity}</span>
                            </div>
                            <div style={{ color: 'var(--text-100)', fontSize: '0.85rem', fontWeight: 500, marginTop: '0.25rem' }}>{c.title}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {/* ── TAB 3: ACCOUNT & ADMIN CONTROLS ────────────────── */}
              {modalTab === 'admin' && (
                <motion.div
                  key="admin"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
                >
                  {/* Security & Account Diagnostics */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '1rem' }}>
                      Security &amp; Account Diagnostics
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Account Status</span>
                        <div style={{ color: userData?.isActive ? 'var(--success)' : 'var(--accent-primary)', fontWeight: 600, marginTop: '0.15rem' }}>
                          {userData?.isActive ? '● Live (Active)' : '○ Suspended / Inactive'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>2FA Hardware Binding</span>
                        <div style={{ color: userData?.twoFactorEnabled ? 'var(--success)' : 'var(--warning)', fontWeight: 600, marginTop: '0.15rem' }}>
                          {userData?.twoFactorEnabled ? '🔒 Active (Secured)' : '⚠️ Unconfigured'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Last Login Telemetry</span>
                        <div style={{ color: 'var(--text-100)', marginTop: '0.15rem' }}>
                          {formatDateTime(userData?.lastLoginAt)}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Origin Host IP</span>
                        <div style={{ color: 'var(--text-100)', fontFamily: 'var(--font-mono)', marginTop: '0.15rem' }}>
                          {userData?.lastLoginIp || 'Localhost / Direct'}
                        </div>
                      </div>
                      <div>
                        <span style={{ color: 'var(--text-400)' }}>Total Login Sessions</span>
                        <div style={{ color: 'var(--text-100)', fontWeight: 600, marginTop: '0.15rem' }}>
                          {userData?.loginCount || 0}
                        </div>
                      </div>
                    </div>

                    {/* ── MFA Admin Control Panel ── */}
                    <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1.25rem' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '1rem', fontWeight: 600 }}>
                        🛡️ MFA &amp; Session Controls
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>

                        {/* Reset MFA Button */}
                        <button
                          onClick={handleResetMfa}
                          disabled={mfaActionLoading !== ''}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.6rem 1rem', borderRadius: 'var(--r-md)',
                            fontSize: '0.82rem', fontWeight: 600, cursor: mfaActionLoading !== '' ? 'not-allowed' : 'pointer',
                            background: userData?.twoFactorEnabled ? 'rgba(239,68,68,0.12)' : 'var(--bg-2)',
                            color: userData?.twoFactorEnabled ? 'var(--accent-primary)' : 'var(--text-400)',
                            border: `1px solid ${userData?.twoFactorEnabled ? 'rgba(239,68,68,0.3)' : 'var(--border)'}`,
                            transition: 'all 0.2s',
                            opacity: mfaActionLoading === 'reset' ? 0.6 : 1,
                          }}
                          title={!userData?.twoFactorEnabled ? 'MFA not configured on this account' : 'Destroy authenticator binding and force re-enrollment'}
                        >
                          {mfaActionLoading === 'reset' ? '⏳' : '🔴'}
                          {mfaActionLoading === 'reset' ? 'Resetting...' : 'Reset MFA'}
                        </button>

                        {/* Clear Lockout Button */}
                        <button
                          onClick={handleClearLockout}
                          disabled={mfaActionLoading !== ''}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.6rem 1rem', borderRadius: 'var(--r-md)',
                            fontSize: '0.82rem', fontWeight: 600, cursor: mfaActionLoading !== '' ? 'not-allowed' : 'pointer',
                            background: 'rgba(234,179,8,0.12)',
                            color: 'var(--warning)',
                            border: '1px solid rgba(234,179,8,0.3)',
                            transition: 'all 0.2s',
                            opacity: mfaActionLoading === 'lockout' ? 0.6 : 1,
                          }}
                          title="Clear brute-force MFA lockout so the user can attempt authentication again"
                        >
                          {mfaActionLoading === 'lockout' ? '⏳' : '🔓'}
                          {mfaActionLoading === 'lockout' ? 'Clearing...' : 'Clear MFA Lockout'}
                        </button>

                        {/* Invalidate Sessions Button */}
                        <button
                          onClick={handleInvalidateSessions}
                          disabled={mfaActionLoading !== ''}
                          style={{
                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                            padding: '0.6rem 1rem', borderRadius: 'var(--r-md)',
                            fontSize: '0.82rem', fontWeight: 600, cursor: mfaActionLoading !== '' ? 'not-allowed' : 'pointer',
                            background: 'rgba(99,102,241,0.12)',
                            color: 'var(--accent-secondary, #818cf8)',
                            border: '1px solid rgba(99,102,241,0.3)',
                            transition: 'all 0.2s',
                            opacity: mfaActionLoading === 'sessions' ? 0.6 : 1,
                          }}
                          title="Force-logout from all devices by incrementing the token version"
                        >
                          {mfaActionLoading === 'sessions' ? '⏳' : '🚫'}
                          {mfaActionLoading === 'sessions' ? 'Invalidating...' : 'Invalidate All Sessions'}
                        </button>
                      </div>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-400)', marginTop: '0.75rem', lineHeight: 1.5 }}>
                        <strong>Reset MFA</strong> destroys the authenticator binding — the user must re-enroll on next login.
                        <strong> Clear Lockout</strong> lifts brute-force rate-limit blocks.
                        <strong> Invalidate Sessions</strong> force-logs out all active devices immediately.
                      </p>
                    </div>
                  </div>

                  {/* Admin Notes Editor */}
                  <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                    <h3 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                      Administrator Notes &amp; Observations
                    </h3>
                    <p style={{ color: 'var(--text-400)', fontSize: '0.85rem', marginBottom: '1rem' }}>
                      Private notes visible only to instructors and administrators.
                    </p>
                    <textarea
                      rows={4}
                      className="form-input"
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      placeholder="e.g. Student granted special lab extension; completed advanced evasion project with distinction..."
                      style={{ resize: 'vertical', marginBottom: '1rem' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Button
                        variant="primary"
                        loading={savingNotes}
                        onClick={handleSaveAdminNotes}
                      >
                        Save Admin Notes
                      </Button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>

        {/* ── MODAL FOOTER ────────────────────────────────────────────── */}
        <div
          style={{
            padding: '1rem 2rem',
            background: 'var(--bg-1)',
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'flex-end',
          }}
        >
          <Button variant="secondary" onClick={onClose}>
            Close Profile
          </Button>
        </div>
      </motion.div>
    </div>
  );
}

AdminUserProfileModal.propTypes = {
  userId: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  authFetch: PropTypes.func.isRequired,
  toast: PropTypes.shape({
    success: PropTypes.func.isRequired,
    error: PropTypes.func.isRequired,
    info: PropTypes.func.isRequired,
  }).isRequired,
  onUserUpdated: PropTypes.func,
};
