import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, adminOnly = false, userOnly = false, permission, courseSection = false }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" />
        <span>Authenticatingâ€¦</span>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  if (userOnly && user.role === 'admin') return <Navigate to="/admin?tab=support" replace />;
  const requiredPermission = courseSection ? (window.location.pathname.endsWith('/projects') ? 'projects' : 'modules') : permission;
  if (!adminOnly && user.role !== 'admin' && requiredPermission && !(user.sidebarPermissions || ['dashboard', 'modules', 'projects', 'audit', 'profile', 'certificates', 'notifications', 'support']).includes(requiredPermission)) return <Navigate to="/" replace />;

  return children;
}
