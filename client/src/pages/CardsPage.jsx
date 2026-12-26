import { useEffect, useState } from 'react';
import { useParams, Link, Navigate, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import CardItem from '../components/CardItem';

const COURSE_META = {
  windows: {
    name: 'Windows Offensive Security',
    icon: '🪟',
    badge: 'WIN-OFFSEC',
    accentColor: 'var(--accent-cyan)',
    modules: {
      title: 'Windows Modules',
      subtitle: 'Core offensive security learning modules & kernel mechanics',
      icon: '🪟 📦',
      accent: 'var(--accent-cyan)',
      tag: 'FUNDAMENTALS & EVASION',
    },
    projects: {
      title: 'Windows Projects',
      subtitle: 'Hands-on offensive tool development projects & payloads',
      icon: '🪟 🔬',
      accent: 'var(--accent-primary)',
      tag: 'PRACTICAL TOOLCRAFT',
    },
  },
  android: {
    name: 'Android Offensive Security',
    icon: '🤖',
    badge: 'AND-OFFSEC',
    accentColor: '#10b981',
    modules: {
      title: 'Android Modules',
      subtitle: 'Runtime instrumentation, Frida hooking, IPC vulnerabilities & ARM64 shellcode',
      icon: '🤖 📦',
      accent: '#10b981',
      tag: 'MOBILE REVERSE & HOOKING',
    },
    projects: {
      title: 'Android Projects',
      subtitle: 'Weaponized APKs, native .so injection, stealth RATs & rootkit evasion frameworks',
      icon: '🤖 🔬',
      accent: '#10b981',
      tag: 'MOBILE WEAPONIZATION',
    },
  },
};

const VALID_SECTIONS = ['modules', 'projects'];
const COMPLEXITY_OPTIONS = [
  { label: 'All', color: 'var(--text-300)' },
  { label: 'Basics', color: 'var(--success)' },
  { label: 'Medium', color: '#f59e0b' },
  { label: 'Hard', color: 'var(--accent-primary)' },
];

export default function CardsPage() {
  const { section, courseId: routeCourseId } = useParams();
  const { authFetch, user, activeCourse, setActiveCourse } = useAuth();
  const navigate = useNavigate();

  const [cards, setCards] = useState([]);
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [deniedMessage, setDeniedMessage] = useState('');

  // Determine current course: from URL route param, or activeCourse if user is enrolled in it, or first enrolled course
  const isEnrolledInActive = user?.role === 'admin' || user?.enrolledCourses?.includes(activeCourse);
  const courseId = (
    routeCourseId ||
    (isEnrolledInActive ? activeCourse : user?.enrolledCourses?.[0]) ||
    'windows'
  ).toLowerCase();

  // Validate section param
  const isValidSection = VALID_SECTIONS.includes(section);
  const currentCourseMeta = COURSE_META[courseId] || COURSE_META.windows;
  const meta = isValidSection
    ? currentCourseMeta[section] || currentCourseMeta.modules
    : currentCourseMeta.modules;

  // Sync active course if URL specified one
  useEffect(() => {
    if (routeCourseId && routeCourseId.toLowerCase() !== activeCourse) {
      const targetCourse = routeCourseId.toLowerCase();
      const canAccess = user?.role === 'admin' || user?.enrolledCourses?.includes(targetCourse);
      if (canAccess) {
        setActiveCourse(targetCourse);
      }
    }
  }, [routeCourseId, activeCourse, user, setActiveCourse]);

  useEffect(() => {
    if (!isValidSection) return;
    setLoading(true);
    setAccessDenied(false);
    setDeniedMessage('');
    setFilter('All');
    setSearch('');

    authFetch(`/cards?courseId=${courseId}&section=${section}`)
      .then(async (res) => {
        if (res.status === 403) {
          const data = await res.json().catch(() => ({}));
          setAccessDenied(true);
          setDeniedMessage(data.message || 'Access denied. You are not enrolled in this course.');
          setCards([]);
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load cards');
        }
        const data = await res.json();
        setCards(Array.isArray(data) ? data : []);
      })
      .catch((err) => {
        console.error('Cards fetch error:', err);
        setCards([]);
      })
      .finally(() => setLoading(false));
  }, [courseId, section, authFetch, isValidSection]);

  const filtered = cards.filter((c) => {
    if (!c) return false;
    const complexity = c.complexity || 'Basics';
    const matchesFilter = filter === 'All' || complexity === filter;
    const title = c.title || '';
    const serial = c.serialNumber || '';
    const matchesSearch =
      !search ||
      title.toLowerCase().includes(search.toLowerCase()) ||
      serial.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  // Redirect if section is not valid
  if (!isValidSection) {
    return <Navigate to="/" replace />;
  }

  // If Access Denied (Scenario 1 or Scenario 2 trying to access a course they are not enrolled in)
  if (!loading && accessDenied) {
    const enrolledCourses = user?.enrolledCourses || [];
    const otherCourse = enrolledCourses.find((c) => c !== courseId);

    return (
      <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '65vh' }}>
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          style={{
            maxWidth: '560px',
            width: '100%',
            padding: '2.5rem',
            background: 'linear-gradient(135deg, rgba(24, 24, 27, 0.95), rgba(12, 12, 14, 0.98))',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            borderRadius: 'var(--r-xl)',
            textAlign: 'center',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 30px rgba(239, 68, 68, 0.15)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Ambient red glow */}
          <div
            style={{
              position: 'absolute',
              top: -50,
              left: '50%',
              transform: 'translateX(-50%)',
              width: 180,
              height: 180,
              background: 'rgba(239, 68, 68, 0.2)',
              filter: 'blur(70px)',
              borderRadius: '50%',
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: '50%',
              background: 'rgba(239, 68, 68, 0.12)',
              border: '1.5px solid rgba(239, 68, 68, 0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
              color: 'var(--accent-primary)',
            }}
          >
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>

          <div style={{
            fontSize: '0.75rem',
            fontFamily: 'var(--font-mono)',
            color: 'var(--accent-primary)',
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
            fontWeight: 700,
            marginBottom: '0.5rem',
          }}>
            HTTP 403 // COURSE_ACCESS_DENIED
          </div>

          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-100)', marginBottom: '0.75rem', letterSpacing: '-0.02em' }}>
            Course Access Restricted
          </h2>

          <p style={{ color: 'var(--text-300)', fontSize: '0.92rem', lineHeight: 1.6, marginBottom: '1.75rem' }}>
            {deniedMessage || `You do not have an active enrollment token for the ${currentCourseMeta.name} Course.`} Under MalForge&apos;s zero-trust security architecture, curriculum materials, source code repositories, and offensive labs are strictly isolated per enrolled course.
          </p>

          <div style={{ display: 'flex', gap: '0.85rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={() => navigate('/')}
              style={{
                padding: '0.65rem 1.4rem',
                borderRadius: 'var(--r-md)',
                background: 'var(--bg-2)',
                border: '1px solid var(--border)',
                color: 'var(--text-200)',
                fontSize: '0.88rem',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--text-300)';
                e.currentTarget.style.color = 'var(--text-100)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border)';
                e.currentTarget.style.color = 'var(--text-200)';
              }}
            >
              ← Return to Dashboard
            </button>

            {otherCourse && (
              <button
                onClick={() => {
                  setActiveCourse(otherCourse);
                  navigate(`/courses/${otherCourse}/${section}`);
                }}
                style={{
                  padding: '0.65rem 1.4rem',
                  borderRadius: 'var(--r-md)',
                  background: otherCourse === 'android' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(6, 182, 212, 0.15)',
                  border: `1px solid ${otherCourse === 'android' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(6, 182, 212, 0.4)'}`,
                  color: otherCourse === 'android' ? '#10b981' : 'var(--accent-cyan)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'none';
                }}
              >
                Switch to {otherCourse === 'android' ? '🤖 Android' : '🪟 Windows'} Course →
              </button>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="page admin-light">
      {/* ── Light-Themed Hero Header ─────────────────────────────────────────────── */}
      <motion.div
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
        <div style={{ zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', fontSize: '0.8rem', color: '#8490a3' }}>
            <Link to="/" style={{ color: '#8490a3', textDecoration: 'none' }} onMouseEnter={(e) => (e.currentTarget.style.color = '#18243a')} onMouseLeave={(e) => (e.currentTarget.style.color = '#8490a3')}>
              Dashboard
            </Link>
            <span style={{ color: '#8490a3' }}>›</span>
            <span style={{ color: currentCourseMeta.accentColor, fontWeight: 600 }}>{currentCourseMeta.name}</span>
            <span style={{ color: '#8490a3' }}>›</span>
            <span style={{ color: meta.accent, fontWeight: 500 }}>{meta.title}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h1 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#18243a', letterSpacing: '-0.02em', margin: 0 }}>
                  {meta.title}
                </h1>
                <span style={{
                  fontSize: '0.7rem', fontWeight: 600, letterSpacing: '0.04em',
                  padding: '2px 8px', borderRadius: '6px',
                  background: courseId === 'android' ? '#e8faf3' : '#eff6ff',
                  color: courseId === 'android' ? '#10b981' : '#2563eb',
                  border: `1px solid ${courseId === 'android' ? '#a7f3d0' : '#bfdbfe'}`,
                  textTransform: 'uppercase'
                }}>
                  {meta.tag}
                </span>
              </div>
              <p style={{ fontSize: '0.82rem', color: '#8490a3', marginTop: '0.2rem', margin: 0 }}>
                {meta.subtitle}
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', zIndex: 1 }}>
          <div style={{
            padding: '0.4rem 0.85rem', borderRadius: '8px',
            background: '#f7f9fc', border: '1px solid #e8edf4',
            fontSize: '0.8rem', color: '#5a6478', fontFamily: 'var(--font-mono)',
          }}>
            <span style={{ color: '#8490a3', marginRight: '0.4rem' }}>INDEXED</span>
            <span style={{ color: '#18243a', fontWeight: 700 }}>{cards.length} UNITS</span>
          </div>
        </div>
      </motion.div>

      {/* ── Toolbar: Search + Filters ─────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.1 }}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          flexWrap: 'wrap', gap: '1rem',
          padding: '0.75rem 1.25rem',
          background: '#ffffff',
          border: '1px solid #e8edf4',
          borderRadius: '14px',
          marginBottom: '1.5rem',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
        }}
        id="cards-toolbar"
      >
        {/* Search input */}
        <div style={{ position: 'relative', width: '320px', minWidth: '240px' }}>
          <svg style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-400)', pointerEvents: 'none' }} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            placeholder="Search title, opcode, or serial…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            id="search-input"
            style={{
              width: '100%', height: '38px',
              paddingLeft: '2.4rem', paddingRight: search ? '2.4rem' : '1rem',
              background: 'var(--bg-0)', border: '1px solid var(--border)',
              borderRadius: 'var(--r-full)', color: 'var(--text-100)',
              fontSize: '0.85rem', fontFamily: 'inherit', outline: 'none',
              transition: 'all 0.2s',
            }}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              style={{
                position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)',
                background: 'transparent', border: 'none', color: 'var(--text-400)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                padding: '2px',
              }}
              title="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {/* Complexity Chips */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }} id="complexity-filter">
          <span style={{ fontSize: '0.78rem', color: 'var(--text-500)', textTransform: 'uppercase', letterSpacing: '0.05em', marginRight: '0.25rem' }}>Tier:</span>
          {COMPLEXITY_OPTIONS.map((opt) => {
            const isActive = filter === opt.label;
            return (
              <button
                key={opt.label}
                onClick={() => setFilter(opt.label)}
                style={{
                  padding: '5px 14px', borderRadius: 'var(--r-full)',
                  fontSize: '0.8rem', fontWeight: isActive ? 600 : 500,
                  cursor: 'pointer', fontFamily: 'inherit',
                  transition: 'all 0.15s ease',
                  border: `1px solid ${isActive ? opt.color : 'var(--border)'}`,
                  background: isActive ? `${opt.color}22` : 'var(--bg-0)',
                  color: isActive ? opt.color : 'var(--text-300)',
                  boxShadow: isActive ? `0 0 10px ${opt.color}33` : 'none',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Match count badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{
            fontSize: '0.78rem', fontFamily: 'var(--font-mono)',
            color: courseId === 'android' ? '#10b981' : 'var(--accent-cyan)',
            background: courseId === 'android' ? 'rgba(16, 185, 129, 0.1)' : 'var(--accent-cyan-dim)',
            border: `1px solid ${courseId === 'android' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6,182,212,0.3)'}`,
            padding: '3px 10px', borderRadius: 'var(--r-full)', fontWeight: 600,
          }}>
            {filtered.length} matching
          </span>
        </div>
      </motion.div>

      {/* ── Content Grid ──────────────────────────────────────────────────── */}
      <div style={{ position: 'relative' }}>
        {loading ? (
          <div className="cards-grid">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="card-item skeleton" style={{ height: 260, borderRadius: 'var(--r-xl)' }} />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '5rem 1rem', textAlign: 'center' }}
          >
            <div style={{ width: '64px', height: '64px', borderRadius: '18px', background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1.25rem', boxShadow: 'var(--shadow-sm)' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--text-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-100)', marginBottom: '0.4rem' }}>No units matched query</h3>
            <p style={{ color: 'var(--text-400)', maxWidth: '420px', margin: '0 auto 1.25rem', fontSize: '0.88rem', lineHeight: 1.6 }}>
              No {section} found matching your current filter &quot;{filter}&quot; {search ? `and keyword "${search}"` : ''}.
            </p>
            <button
              onClick={() => { setFilter('All'); setSearch(''); }}
              style={{
                padding: '6px 16px', borderRadius: 'var(--r-md)',
                background: 'var(--bg-1)', border: '1px solid var(--border)',
                color: 'var(--text-200)', fontSize: '0.82rem', cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              Reset Filters
            </button>
          </motion.div>
        ) : (
          <div className="cards-grid" id="cards-grid">
            {filtered.map((card, idx) => (
              <CardItem key={card._id} card={card} index={idx} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
