import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useState, useEffect, useRef } from 'react';
import { LayoutDashboard, Layers, FolderKanban, Folder, Users, ShieldCheck, User, Bell, Award, LifeBuoy, ChevronDown, ChevronUp, Plus, List, Circle, Key, Activity, LogOut } from 'lucide-react';

export default function Navbar() {
  const { user, logout, isAdmin, activeCourse, authFetch } = useAuth();
const [unreadCount, setUnreadCount] = useState(0);
const [profileAvatar, setProfileAvatar] = useState('');

useEffect(() => {
  if (!user) return;
  let cancelled = false;
  const fetchCount = async () => {
    try {
      const r = await authFetch('/notifications/unread-count');
      if (r.ok) {
        const d = await r.json();
        if (!cancelled && typeof d.count === 'number') setUnreadCount(d.count);
      }
    } catch {}
  };
  fetchCount();
  const interval = setInterval(fetchCount, 30000);
  return () => { cancelled = true; clearInterval(interval); };
}, [user, authFetch]);
  useEffect(() => {
    if (!user) { setProfileAvatar(''); return undefined; }
    let cancelled = false;
    const syncProfileAvatar = async () => {
      try {
        const response = await authFetch('/profile/me');
        if (!response.ok) return;
        const data = await response.json();
        if (!cancelled) setProfileAvatar(data.profile?.avatar || '');
      } catch {}
    };
    const handleProfileUpdated = event => setProfileAvatar(event.detail?.avatar || '');
    syncProfileAvatar();
    window.addEventListener('malforge:profile-updated', handleProfileUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener('malforge:profile-updated', handleProfileUpdated);
    };
  }, [user, authFetch]);
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef(null);
  const [expanded, setExpanded] = useState({});

  useEffect(() => {
    if (!profileMenuOpen) return undefined;
    const closeOnOutsideClick = event => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileMenuOpen]);

  useEffect(() => { setProfileMenuOpen(false); }, [location.pathname, location.search]);

  const enrolled = user?.enrolledCourses || [];
  const currentCourse = activeCourse || enrolled[0] || 'windows';

  const pathMatches = (path) => {
    if (!path) return false;
    if (path.startsWith('/#')) return location.pathname === '/' && location.hash === path.slice(1);
    if (path === '/') return location.pathname === '/' && !location.search;

    if (path.startsWith('/admin')) {
      if (location.pathname !== '/admin') return false;

      const [pathWithoutHash, itemHash] = path.split('#');
      const [, queryString] = pathWithoutHash.split('?');
      const itemParams = new URLSearchParams(queryString || '');
      const currentParams = new URLSearchParams(location.search);
      const currentTab = currentParams.get('tab') || 'overview';
      const currentHash = location.hash ? location.hash.replace('#', '') : '';
      if ((itemParams.get('tab') || 'overview') !== currentTab) return false;
      for (const key of ['view', 'filter', 'section', 'courseId']) {
        if (itemParams.get(key) !== currentParams.get(key)) return false;
      }
      if (itemHash && currentHash !== itemHash) return false;
      if (!itemHash && currentHash) return false;
      return true;
    }

    if (path.startsWith('/profile')) {
      const tab = path.includes('tab=') ? path.split('tab=')[1]?.split('&')[0] : null;
      if (location.pathname !== '/profile') return false;
      const queryTab = new URLSearchParams(location.search).get('tab');
      if (tab) return queryTab === tab;
      return !queryTab;
    }

    if (path.startsWith('/courses/')) {
      if (location.pathname === path) return true;
      if (location.pathname === '/modules' && path === `/courses/${currentCourse}/modules`) return true;
      if (location.pathname === '/projects' && path === `/courses/${currentCourse}/projects`) return true;
      return false;
    }

    const [pathname, queryString] = path.split('?');
    if (location.pathname !== pathname) return false;
    const expected = new URLSearchParams(queryString || '');
    const actual = new URLSearchParams(location.search);
    const keys = new Set([...expected.keys(), ...actual.keys()]);
    for (const key of keys) if (expected.get(key) !== actual.get(key)) return false;
    return true;
  };

  const itemActive = (item) => {
    if (item.path) return pathMatches(item.path);
    if (item.children) return item.children.some(itemActive);
    return false;
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', path: '/', icon: LayoutDashboard },
    {
      id: 'modules', label: 'All Modules', icon: Layers, children: [
        { label: 'Add New Module', path: '/admin?tab=cards&section=modules', icon: Plus },
        { label: 'Android Modules', path: '/courses/android/modules', icon: Circle },
        { label: 'Windows Modules', path: '/courses/windows/modules', icon: Circle },
      ]
    },
    {
      id: 'projects', label: 'Projects', icon: FolderKanban, children: [
        { label: 'Add New Project', path: '/admin?tab=cards&section=projects', icon: Plus },
        { label: 'Android Projects', path: '/admin?tab=cards&section=projects&courseId=android', icon: Circle },
        { label: 'Windows Projects', path: '/admin?tab=cards&section=projects&courseId=windows', icon: Circle },
      ]
    },
    {
      id: 'repos', label: 'All Repositories', icon: Folder, children: [
        { label: 'Create Repository', path: '/admin?tab=repos#create', icon: Plus },
        { label: 'All Repositories', path: '/admin?tab=repos', icon: List },
      ]
    },
    {
      id: 'users', label: 'All Users', icon: Users, children: [
        { label: 'Add New User', path: '/admin?tab=users#invite', icon: Key },
        { label: 'All Users', path: '/admin?tab=users', icon: List },
      ]
    },
    { id: 'audit', label: 'Audit Logs', path: '/admin?tab=audit', icon: ShieldCheck },
    {
      id: 'profile', label: 'Profile', icon: User, children: [
        { label: 'Personal Details', path: '/profile?tab=personal', icon: Circle },
        { label: 'Change Password', path: '/profile?tab=password', icon: Key },
      ]
    },
    {
      id: 'notifications', label: 'Notifications', icon: Bell, children: [
        { label: 'Create Notification', path: '/admin?tab=notifications&view=create&filter=all', icon: Plus },
        { label: 'All Sent Notifications', path: '/admin?tab=notifications&view=sent&filter=all', icon: List },
        {
          id: 'notification-platforms', label: 'Sent by Platform', icon: Circle, children: [
            { label: 'Windows', path: '/admin?tab=notifications&view=sent&filter=windows', icon: Circle },
            { label: 'Android', path: '/admin?tab=notifications&view=sent&filter=android', icon: Circle },
          ]
        },
      ]
    },
    {
      id: 'certification', label: 'Certification', icon: Award, children: [
        { label: 'Add Certificate', path: '/admin?tab=certification&view=templates', icon: Plus },
        { label: 'Issue Certificates', path: '/admin?tab=certification&view=issue', icon: List },
        { label: 'Issued Certificates', path: '/admin?tab=certification&view=issued', icon: Award },
      ]
    },
    {
      id: 'support', label: 'Support Queries', icon: LifeBuoy, children: [
        { label: 'All Support Queries', path: '/admin?tab=support', icon: List },
        { label: 'Resolved Tickets', path: '/admin?tab=support&filter=resolved', icon: Circle },
      ]
    },
  ];

  const studentNavItems = [
    { id: 'dashboard', label: 'Dashboard', path: '/', icon: LayoutDashboard },
    { id: 'repositories', label: 'Repositories', path: '/repositories', icon: Folder },
    { id: 'modules', label: 'Modules', icon: Layers, children: enrolled.filter(c => ['windows', 'android'].includes(c)).map(c => ({ label: `${c === 'windows' ? 'Windows' : 'Android'} Modules`, path: `/courses/${c}/modules`, icon: Circle })) },
    { id: 'projects', label: 'Projects', icon: FolderKanban, children: enrolled.filter(c => ['windows', 'android'].includes(c)).map(c => ({ label: `${c === 'windows' ? 'Windows' : 'Android'} Projects`, path: `/courses/${c}/projects`, icon: Circle })) },
    { id: 'audit', label: 'My Audit Log', path: '/my-audit-logs', icon: ShieldCheck },
    { id: 'profile', label: 'Profile', icon: User, children: [
      { label: 'Personal Details', path: '/profile?tab=personal', icon: Circle },
      { label: 'Change Password', path: '/profile?tab=password', icon: Key },
    ] },
    { id: 'certificates', label: 'My Certificates', path: '/certificates', icon: Award },
    { id: 'notifications', label: 'Notifications', icon: Bell, children: [
      { label: 'General Notifications', path: '/notifications?type=general', icon: Circle },
      { label: 'Admin Notifications', path: '/notifications?type=admin', icon: Circle },
    ] },
    { id: 'support', label: 'Support Queries', icon: LifeBuoy, children: [
      { label: 'Raise a Ticket / My Tickets', path: '/support', icon: Plus },
      { label: 'Resolved Tickets', path: '/support?filter=resolved', icon: Circle },
    ] },
  ];
  const userPermissions = user?.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support'];
  const visibleNavItems = isAdmin ? navItems : studentNavItems.filter(item => item.id === 'repositories' || userPermissions.includes(item.id));

  useEffect(() => {
    navItems.forEach(item => {
      if (item.children && item.children.some(itemActive)) setExpanded(s => ({ ...s, [item.id]: true }));
    });
  }, [location.pathname, location.search, location.hash]);

  if (!user) return null;

  const toggle = (id) => setExpanded(s => ({ ...s, [id]: !s[id] }));

  const renderItems = (items, depth = 0) => items.map((item) => {
    const hasChildren = Array.isArray(item.children) && item.children.length > 0;
    const isOpen = hasChildren ? (expanded[item.id] === true) : false;
    const active = item.path ? pathMatches(item.path) : false;
    const Icon = item.icon;
    if (hasChildren) {
      return (
        <div className="app-nav-node" key={item.id || item.label}>
          <button type="button" className={`nav-link app-nav-parent ${active ? 'active' : ''}`} onClick={() => toggle(item.id)} style={{ paddingLeft: `${0.5 + depth * 0.8}rem` }}>
            <Icon size={15} className="app-nav-lucide" />
            <span>{item.label}</span>
            <span className="app-nav-chevron" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center' }}>
              {isOpen ? <ChevronUp size={14} strokeWidth={2.5} /> : <ChevronDown size={14} strokeWidth={2.5} />}
            </span>
          </button>
          {isOpen && <div className="app-nav-children">{renderItems(item.children, depth + 1)}</div>}
        </div>
      );
    }
    return (
      <Link key={item.label} to={item.path} onClick={() => setMenuOpen(false)} className={`nav-link ${active ? 'active' : ''}`} style={{ paddingLeft: `${0.85 + depth * 0.8}rem` }}>
        <Icon size={15} className="app-nav-lucide" />
        <span>{item.label}</span>
      </Link>
    );
  });

  return (
    <>
      <nav className={`navbar app-sidebar${menuOpen ? ' sidebar-open' : ''}`} id="main-navbar">
        <Link to="/" className="navbar-brand app-brand">
          <img className="navbar-logo-image" src="/images/malforge-black%20logo.png" alt="MalForge" />
        </Link>
        <button className="nav-toggle app-sidebar-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">{menuOpen ? 'X' : 'MENU'}</button>

        <div className={`navbar-center app-nav-groups ${menuOpen ? 'open' : ''}`}>
          {visibleNavItems.map((item) => {
            const hasChildren = Array.isArray(item.children);
            const open = expanded[item.id] === true;
            const active = item.path ? pathMatches(item.path) : false;
            const Icon = item.icon;
            if (!hasChildren) {
              return (
                <div className="app-nav-node" key={item.id}>
                  <Link to={item.path} onClick={() => setMenuOpen(false)} className={`nav-link ${active ? 'active' : ''}`}>
                    <Icon size={16} className="app-nav-lucide" />
                    <span>{item.label}</span>
                  </Link>
                </div>
              );
            }
            return (
              <div className="app-nav-node" key={item.id}>
                <button type="button" className={`nav-link app-nav-parent ${active ? 'active' : ''}`} onClick={() => toggle(item.id)}>
                  <Icon size={16} className="app-nav-lucide" />
                  <span>{item.label}</span>
                  <span className="app-nav-chevron" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center' }}>
                    {open ? <ChevronUp size={14} strokeWidth={2.5} /> : <ChevronDown size={14} strokeWidth={2.5} />}
                  </span>
                </button>
                {open && <div className="app-nav-children">{renderItems(item.children, 1)}</div>}
              </div>
            );
          })}
        </div>

      </nav>

      <header className="app-topbar">
        <div className="app-topbar-left">
          <button className="nav-toggle app-menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">MENU</button>
          <div className="app-workspace-selector">
            <span>Workspace</span>
            <strong>MalForge LMS</strong>
          </div>
        </div>
        <div className="navbar-right">
          {(isAdmin || userPermissions.includes('notifications')) && <Link to="/notifications" className="app-icon-btn" aria-label="Notifications" style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
  <Bell size={18} />
  {unreadCount > 0 && (
    <span style={{ position: 'absolute', top: -4, right: -4, background: '#ef4444', color: '#fff', borderRadius: '50%', fontSize: '0.6rem', minWidth: 16, height: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', fontWeight: 700 }}>
      {unreadCount > 99 ? '99+' : unreadCount}
    </span>
  )}
</Link>}
          <div className="profile-menu" ref={profileMenuRef}>
            <button type="button" className={`profile-menu-trigger${profileMenuOpen ? ' open' : ''}`} aria-label="Open profile menu" aria-haspopup="menu" aria-expanded={profileMenuOpen} onClick={() => setProfileMenuOpen(value => !value)}>
              {profileAvatar || user.avatar || user.avatarUrl || user.profileImage
                ? <img className="profile-menu-avatar" src={profileAvatar || user.avatar || user.avatarUrl || user.profileImage} alt="" />
                : <span className="profile-menu-avatar profile-menu-initials">{(user.fullName || user.username || 'U').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()}</span>}
              <span className="profile-menu-trigger-copy"><strong>{user.fullName || user.username}</strong><small>{user.email || user.role}</small></span>
              <ChevronDown className="profile-menu-trigger-chevron" size={15} />
            </button>
            {profileMenuOpen && <div className="profile-menu-panel" role="menu" aria-label="Profile menu">
              <div className="profile-menu-identity">
                {profileAvatar || user.avatar || user.avatarUrl || user.profileImage
                  ? <img className="profile-menu-avatar" src={profileAvatar || user.avatar || user.avatarUrl || user.profileImage} alt="" />
                  : <span className="profile-menu-avatar profile-menu-initials">{(user.fullName || user.username || 'U').split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase()}</span>}
                <span><strong>{user.fullName || user.username}</strong><small>{user.email || user.role}</small></span>
              </div>
              <div className="profile-menu-items">
                <Link to="/profile" role="menuitem" className="profile-menu-item"><User size={17} /><span>Profile</span></Link>
                <Link to={isAdmin ? '/admin?tab=support' : '/support'} role="menuitem" className="profile-menu-item"><LifeBuoy size={17} /><span>Support</span></Link>
                <Link to={isAdmin ? '/admin?tab=audit' : '/my-audit-logs'} role="menuitem" className="profile-menu-item"><Activity size={17} /><span>Activities</span><small>Audit logs</small></Link>
              </div>
              <div className="profile-menu-bottom">
                <button type="button" role="menuitem" className="profile-menu-item sign-out" onClick={logout}><LogOut size={17} /><span>Sign Out</span></button>
              </div>
            </div>}
          </div>
        </div>
      </header>
    </>
  );
}
