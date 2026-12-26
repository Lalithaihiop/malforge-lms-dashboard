import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Users, UserCheck, UserX, BookOpen, FolderGit2, HardDrive, Monitor, Smartphone, Layers, Activity, Server, Plus, RefreshCw, Search, Filter, ArrowUpDown, Eye, Key, FolderPlus } from 'lucide-react';

const palette = {
  primary: '#5145E5', primaryHover: '#4338CA', bg: '#F7F9FC', card: '#FFFFFF',
  text: '#18243A', secondary: '#8490A3', border: '#E8EDF4', active: '#F0F0FF',
  success: '#16B887', warning: '#F5A623', danger: '#EF6464', info: '#5995F5',
};

function KpiCard({ title, value, description, icon: Icon, tone }) {
  const toneColor = tone === 'success' ? palette.success : tone === 'warning' ? palette.warning : tone === 'danger' ? palette.danger : tone === 'info' ? palette.info : palette.primary;
  return (
    <div className="db-kpi-card">
      <div className="db-kpi-head">
        <span className="db-kpi-title">{title}</span>
        <span className="db-kpi-icon" style={{ color: toneColor, background: toneColor + '14' }}><Icon size={16} /></span>
      </div>
      <div className="db-kpi-value">{value}</div>
      <div className="db-kpi-desc">{description}</div>
    </div>
  );
}

function DistCard({ title, value, description, icon: Icon, color, ratio = 0 }) {
  return (
    <div className="db-dist-card">
      <div className="db-dist-head">
        <span className="db-dist-icon" style={{ color, background: color + '14' }}><Icon size={16} /></span>
        <span className="db-dist-title">{title}</span>
      </div>
      <div className="db-dist-value" style={{ color }}>{value}</div>
      <div className="db-dist-desc">{description}</div>
      <div className="db-dist-bar"><span style={{ width: `${Math.min(100, Math.max(0, ratio))}%`, background: color }} /></div>
    </div>
  );
}

export default function DashboardPage() {
  const { authFetch, user, isAdmin, setActiveCourse } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [studentTickets, setStudentTickets] = useState([]);
  const [lastRefreshed, setLastRefreshed] = useState(new Date());
  const [search, setSearch] = useState('');

  const enrolled = user?.enrolledCourses || [];
  const hasWindows = isAdmin || enrolled.includes('windows');
  const hasAndroid = isAdmin || enrolled.includes('android');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (isAdmin) {
        const [overviewRes, usersRes] = await Promise.all([
          authFetch('/admin/overview'),
          authFetch('/auth/users'),
        ]);
        if (overviewRes.ok) setOverview(await overviewRes.json());
        if (usersRes.ok) {
          const data = await usersRes.json();
          setUsers(Array.isArray(data.users) ? data.users : []);
        }
      } else {
        const [profileRes, ticketsRes] = await Promise.all([
          authFetch('/profile/me'),
          authFetch('/support/mine'),
        ]);
        if (profileRes.ok) {
          const data = await profileRes.json();
          if (data.courseStats) {
            const certifications = data.profile?.certifications || [];
            setOverview({ cards: data.courseStats, profile: data.profile, certifications });
          }
        }
        if (ticketsRes.ok) {
          const data = await ticketsRes.json();
          setStudentTickets(data.queries || []);
        }
      }
    } catch (e) {
      // Individual dashboard sections retain their own empty and error states.
    }
    finally { setLoading(false); setLastRefreshed(new Date()); }
  }, [authFetch, isAdmin]);

  useEffect(() => { load(); }, [load]);

  const launch = (course, section) => { setActiveCourse(course); navigate(`/courses/${course}/${section}`); };

  const totalUsers = overview?.users?.total ?? (isAdmin ? 0 : enrolled.length || 0);
  const activeUsers = overview?.users?.active ?? (isAdmin ? 0 : enrolled.length || 0);
  const inactiveUsers = overview?.users?.inactive ?? 0;
  const coursesCount = overview?.cards?.total ?? 10;
  const reposCount = overview?.repos?.total ?? 0;
  const diskUsage = overview?.repos?.totalSize ? `${(overview.repos.totalSize / 1024).toFixed(0)} KB` : '0 B';

  const windowsOnly = overview?.users?.distribution?.windowsOnly ?? 0;
  const androidOnly = overview?.users?.distribution?.androidOnly ?? 0;
  const dualEnrolled = overview?.users?.distribution?.bothCourses ?? 0;
  const awaitingTrack = overview?.users?.distribution?.noneEnrolled ?? (isAdmin ? (overview?.users?.total ?? 3) : 0);
  const enrollmentTotal = windowsOnly + androidOnly + dualEnrolled + awaitingTrack;
  const modulesTotal = overview?.cards?.modules || 0;
  const projectsTotal = overview?.cards?.projects || 0;
  const moduleShare = modulesTotal + projectsTotal ? Math.round(modulesTotal * 100 / (modulesTotal + projectsTotal)) : 0;

  const filteredUsers = users.filter(u =>
    (u.username || '').toLowerCase().includes(search.toLowerCase()) ||
    (u.email || '').toLowerCase().includes(search.toLowerCase())
  );

  const trackLabel = (u) => {
    const courses = u.enrolledCourses || [];
    if (courses.includes('windows') && courses.includes('android')) return 'Windows + Android';
    if (courses.includes('android')) return 'Android';
    if (courses.includes('windows')) return 'Windows';
    return 'Unassigned';
  };

  if (!isAdmin) {
    const courseNames = { windows: 'Windows Security', android: 'Android Security' };
    const statsByCourse = overview?.cards || {};
    const certificates = overview?.certifications || [];
    const courseRows = enrolled.map(courseId => {
      const stats = statsByCourse[courseId] || {};
      const percentage = stats.progressPercentage || 0;
      const issued = certificates.find(cert => String(cert.course || '').toLowerCase().includes(courseId));
      const certificateTicket = studentTickets.find(ticket =>
        String(ticket.subject || '').toLowerCase().includes('certificate request') &&
        String(ticket.subject || '').toLowerCase().includes(courseId)
      );
      return { courseId, stats, percentage, issued, certificateTicket };
    });
    const allCompleted = courseRows.reduce((sum, row) => sum + (row.stats.completedTotal || 0), 0);
    const allTotal = courseRows.reduce((sum, row) => sum + (row.stats.totalCards || 0), 0);
    const overallPercent = allTotal ? Math.round(allCompleted * 100 / allTotal) : 0;
    const issuedCount = certificates.length;

    return (
      <main className="page student-dashboard" style={{ maxWidth: 1180, margin: '0 auto', padding: '2rem', color: '#18243a' }}>
        <header className="student-dashboard-header screen-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 24 }}>
          <div><h1 style={{ margin: 0, fontSize: 'clamp(1.45rem, 2vw, 1.7rem)', color: '#18243a' }}>Welcome, {user?.username || 'Student'}</h1><p style={{ margin: '6px 0 0', color: '#718096' }}>Track your module and project progress, and check your certificate status.</p></div>
          <button className="db-refresh-btn" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh</button>
        </header>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 28 }}>
          {[
            { label: 'Learning items complete', value: `${allCompleted} / ${allTotal}`, note: `${overallPercent}% combined course progress`, color: '#5145e5' },
            { label: 'Certificates issued', value: issuedCount, note: issuedCount ? 'Available in My Certificates' : 'No certificate issued yet', color: '#16a36a' },
            { label: 'Enrolled courses', value: courseRows.length, note: courseRows.map(row => courseNames[row.courseId] || row.courseId).join(' · ') || 'No course assigned', color: '#3182ce' },
          ].map(item => <article className="student-summary-card" key={item.label} style={{ background: '#fff', border: '1px solid #e5eaf1', borderRadius: 14, padding: '18px 20px', boxShadow: '0 5px 18px rgba(25, 40, 70, .04)' }}><div style={{ fontSize: 13, color: '#718096', fontWeight: 650 }}>{item.label}</div><div style={{ fontSize: 28, fontWeight: 800, color: item.color, margin: '8px 0 3px' }}>{item.value}</div><div style={{ fontSize: 12, color: '#8490a3' }}>{item.note}</div></article>)}
        </section>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: 12, marginBottom: 14 }}><div><h2 style={{ margin: 0, fontSize: 20, color: '#18243a' }}>Your course progress</h2><p style={{ margin: '5px 0 0', color: '#8490a3', fontSize: 13 }}>Modules and projects are tracked separately for each enrolled course.</p></div></div>
        {loading && <p style={{ color: '#718096' }}>Loading your progress…</p>}
        {!loading && courseRows.length === 0 && <article style={{ background: '#fff', border: '1px solid #e5eaf1', borderRadius: 14, padding: 22, color: '#718096' }}>You are not enrolled in a course yet. Contact your administrator for course access.</article>}
        <section className="student-course-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 16 }}>
          {courseRows.map(({ courseId, stats, percentage, issued, certificateTicket }) => {
            const eligible = percentage >= 70;
            const pending = certificateTicket && certificateTicket.status !== 'Resolved';
            const moduleProgress = stats.moduleCards ? Math.round((stats.completedModules || 0) * 100 / stats.moduleCards) : 0;
            const projectProgress = stats.projectCards ? Math.round((stats.completedProjects || 0) * 100 / stats.projectCards) : 0;
            return <article className="student-course-card" key={courseId} style={{ background: '#fff', border: '1px solid #e5eaf1', borderRadius: 16, padding: 20, boxShadow: '0 5px 18px rgba(25, 40, 70, .04)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><div><h3 style={{ margin: 0, color: '#18243a', fontSize: 18 }}>{courseNames[courseId] || courseId}</h3><p style={{ margin: '5px 0 0', color: '#8490a3', fontSize: 13 }}>Combined modules and projects</p></div><div className={`student-course-donut${eligible ? ' eligible' : ''}`} style={{ '--course-progress': `${Math.min(percentage, 100)}%` }} role="img" aria-label={`${percentage}% course completion`}><div><strong>{percentage}%</strong><span>Complete</span></div></div></div>
              <div className="student-course-progress-track" style={{ height: 8, background: '#edf1f6', borderRadius: 99, overflow: 'hidden', margin: '16px 0' }}><div style={{ height: '100%', width: `${Math.min(percentage, 100)}%`, background: eligible ? '#16b887' : '#5145e5', borderRadius: 99, transition: 'width .25s ease' }} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="student-stat-card" style={{ background: '#f8fafc', borderRadius: 10, padding: 12 }}><div style={{ color: '#718096', fontSize: 12 }}>Modules completed</div><strong style={{ display: 'block', color: '#18243a', fontSize: 17, marginTop: 4 }}>{stats.completedModules || 0} <span style={{ color: '#8490a3', fontSize: 13, fontWeight: 500 }}>/ {stats.moduleCards || 0}</span></strong><div className="student-mini-track"><i style={{ width: `${moduleProgress}%` }} /></div></div>
                <div className="student-stat-card" style={{ background: '#f8fafc', borderRadius: 10, padding: 12 }}><div style={{ color: '#718096', fontSize: 12 }}>Projects completed</div><strong style={{ display: 'block', color: '#18243a', fontSize: 17, marginTop: 4 }}>{stats.completedProjects || 0} <span style={{ color: '#8490a3', fontSize: 13, fontWeight: 500 }}>/ {stats.projectCards || 0}</span></strong><div className="student-mini-track"><i className="projects" style={{ width: `${projectProgress}%` }} /></div></div>
              </div>
              <div style={{ marginTop: 15, borderTop: '1px solid #edf1f6', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, color: issued ? '#13875b' : pending ? '#b7791f' : eligible ? '#13875b' : '#718096', fontWeight: 700 }}>{issued ? 'Certificate issued' : pending ? `Request ${certificateTicket.status.toLowerCase()}` : eligible ? 'Eligible to request certificate' : 'No certificate available yet · 70% completion required'}</div>
                {issued ? <Link to="/certificates" style={{ color: '#5145e5', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>View certificate →</Link> : pending ? <Link to="/support" style={{ color: '#5145e5', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>View request →</Link> : eligible ? <Link to="/support" state={{ prefillQuery: { subject: `Certificate request - ${courseNames[courseId] || courseId}`, message: `I have reached ${percentage}% course progress in ${courseNames[courseId] || courseId} and would like to request a certificate. Please review my eligibility.` } }} style={{ color: '#5145e5', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>Raise a certificate query →</Link> : null}
              </div>
            </article>;
          })}
        </section>
        <section className="student-certificate-note" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', background: '#f4f5ff', border: '1px solid #e5e5ff', borderRadius: 14, padding: '16px 20px', marginTop: 22 }}><div><strong style={{ color: '#18243a' }}>Certificate review</strong><p style={{ margin: '4px 0 0', color: '#718096', fontSize: 13 }}>Certificates appear here once issued. At 70% course progress, you can raise a query for an admin to review.</p></div><Link to="/certificates" style={{ color: '#5145e5', fontSize: 13, fontWeight: 750, textDecoration: 'none' }}>My Certificates →</Link></section>
      </main>
    );
  }

  return (
    <div className="page db-page">
      <div className="db-header screen-heading">
        <div>
          <h1 className="db-title">Platform Overview</h1>
          <p className="db-subtitle">Last refreshed: {lastRefreshed.toLocaleString()}</p>
        </div>
        <button className="db-refresh-btn" onClick={load} disabled={loading}>
          <RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </div>

      <div className="db-kpi-grid">
        <KpiCard title="Total Users" value={totalUsers} description="All registered platform users" icon={Users} tone="primary" />
        <KpiCard title="Active Users" value={activeUsers} description="Currently active accounts" icon={UserCheck} tone="success" />
        <KpiCard title="Inactive / Pending" value={inactiveUsers} description="Awaiting activation or disabled" icon={UserX} tone="warning" />
        <KpiCard title="Courses & Programs" value={coursesCount} description="Published curricula" icon={BookOpen} tone="info" />
        <KpiCard title="Repositories" value={reposCount} description="Managed artifact repositories" icon={FolderGit2} tone="primary" />
        <KpiCard title="Disk Usage" value={diskUsage} description="Total storage consumed" icon={HardDrive} tone="secondary" />
      </div>

      <div className="db-section">
        <h2 className="db-section-title">Curricula Distribution &amp; Course Enrollment Ratios</h2>
        <div className="db-dist-grid">
          <DistCard title="Windows Only" value={windowsOnly} description="Enrolled in Windows track only" icon={Monitor} color={palette.info} ratio={enrollmentTotal ? windowsOnly * 100 / enrollmentTotal : 0} />
          <DistCard title="Android Only" value={androidOnly} description="Enrolled in Android track only" icon={Smartphone} color={palette.success} ratio={enrollmentTotal ? androidOnly * 100 / enrollmentTotal : 0} />
          <DistCard title="Dual Enrolled" value={dualEnrolled} description="Enrolled in both tracks" icon={Layers} color={palette.primary} ratio={enrollmentTotal ? dualEnrolled * 100 / enrollmentTotal : 0} />
          <DistCard title="Awaiting Track" value={awaitingTrack} description="No track assigned yet" icon={Activity} color={palette.warning} ratio={enrollmentTotal ? awaitingTrack * 100 / enrollmentTotal : 0} />
        </div>
        <div className="db-reports-grid">
          <article className="db-report-card">
            <div className="db-report-heading"><div><span className="db-report-eyebrow">CONTENT MIX</span><h3>Learning catalog</h3></div><span className="db-report-total">{modulesTotal + projectsTotal} items</span></div>
            <div className="db-catalog-chart-row">
              <div className="db-donut-chart" role="img" aria-label={`${modulesTotal} modules and ${projectsTotal} projects`} style={{ '--chart-slice': `${moduleShare}%` }}><div><strong>{modulesTotal + projectsTotal}</strong><span>Total items</span></div></div>
              <div className="db-chart-legend">
                <div><i className="modules" /><span>Modules</span><strong>{modulesTotal}</strong></div>
                <div><i className="projects" /><span>Projects</span><strong>{projectsTotal}</strong></div>
              </div>
            </div>
          </article>
          <article className="db-report-card">
            <div className="db-report-heading"><div><span className="db-report-eyebrow">ENROLLMENT</span><h3>Track distribution</h3></div><span className="db-report-total">{enrollmentTotal} students</span></div>
            <div className="db-enrollment-chart">
              {[
                ['Windows only', windowsOnly, palette.info],
                ['Android only', androidOnly, palette.success],
                ['Dual enrolled', dualEnrolled, palette.primary],
                ['Awaiting track', awaitingTrack, palette.warning],
              ].map(([label, value, color]) => <div className="db-enrollment-row" key={label}><div><span>{label}</span><strong>{value}</strong></div><div className="db-enrollment-track"><i style={{ width: `${enrollmentTotal ? value * 100 / enrollmentTotal : 0}%`, background: color }} /></div></div>)}
            </div>
          </article>
        </div>
      </div>

      <div className="db-bottom-grid">
        <div className="db-panel">
          <div className="db-panel-head">
            <h3>Operatives Status Directory</h3>
            <div className="db-panel-tools">
              <div className="db-search"><Search size={14} /><input placeholder="Search users..." value={search} onChange={e => setSearch(e.target.value)} /></div>
              <button className="db-tool-btn"><Filter size={14} /> Filter</button>
              <button className="db-tool-btn"><ArrowUpDown size={14} /> Sort</button>
            </div>
          </div>
          <div className="db-table-wrap">
            <table className="db-table">
              <thead>
                <tr>
                  <th>User Profile</th>
                  <th>Role</th>
                  <th>Assigned Track</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={5} className="db-empty">Loading...</td></tr>}
                {!loading && filteredUsers.length === 0 && <tr><td colSpan={5} className="db-empty">No users found.</td></tr>}
                {!loading && filteredUsers.map(u => (
                  <tr key={u._id || u.id}>
                    <td>
                      <div className="db-user-cell">
                        <span className="db-avatar">{(u.username || 'U').slice(0,2).toUpperCase()}</span>
                        <div>
                          <div className="db-user-name">{u.username}</div>
                          <div className="db-user-email">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className="db-role">{u.role}</span></td>
                    <td>{trackLabel(u)}</td>
                    <td>
                      <span className={`db-status ${u.isActive ? 'active' : 'inactive'}`}>{u.isActive ? 'Active' : 'Inactive'}</span>
                    </td>
                    <td>
                      <Link to="/admin?tab=users" className="db-action-link"><Eye size={13} /> View</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="db-panel">
          <h3>Lab Infrastructure</h3>
          <div className="db-infra-list">
            <div className="db-infra-row"><span>Infrastructure Health</span><span className="db-badge db-badge-success"><span className="db-dot" /> Healthy</span></div>
            <div className="db-infra-row"><span>Curricula Published</span><strong>{coursesCount}</strong></div>
            <div className="db-infra-row"><span>Artifact Repositories</span><strong>{reposCount}</strong></div>
            <div className="db-infra-row"><span>Sandbox Isolation Mode</span><strong>Enabled</strong></div>
          </div>
          <div className="db-infra-actions">
            <Link to="/admin?tab=users#invite" className="db-btn db-btn-primary"><Key size={14} /> Generate Encrypted Invite</Link>
            <Link to="/admin?tab=repos" className="db-btn db-btn-outline"><FolderPlus size={14} /> Create New Repository</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
