import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import { AnimatePresence } from 'framer-motion';
import { useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Navbar from './components/Navbar';
import LoginPage from './pages/LoginPage';
import InviteRegisterPage from './pages/InviteRegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import DashboardPage from './pages/DashboardPage';
import StudentRepositoriesPage from './pages/StudentRepositoriesPage';
import CardsPage from './pages/CardsPage';
import QuizPage from './pages/QuizPage';
import AdminPage from './pages/AdminPage';
import RepoPage from './pages/RepoPage';
import ProfilePage from './pages/ProfilePage';
import NotificationsPage from './pages/NotificationsPage';
import SupportPage from './pages/SupportPage';
import MyAuditLogsPage from './pages/MyAuditLogsPage';
import StudentCertificatesPage from './pages/StudentCertificatesPage';
import PageTransition from './components/PageTransition';

function GuestOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="loading"><div className="spinner" /><span>Checking session...</span></div>;
  }

  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />;
  return children;
}

function AnimatedRoutes() {
  const location = useLocation();
  const { user } = useAuth();

  return (
    <main className={`app-content${user ? ' app-content-auth' : ''}`}>
    <AnimatePresence mode="wait">
      <Routes key={location.pathname.startsWith('/repo/') ? 'repository-workspace' : location.pathname} location={location}>
        <Route path="/login" element={
          <GuestOnlyRoute><PageTransition><LoginPage /></PageTransition></GuestOnlyRoute>
        } />
        <Route path="/invite" element={
          <GuestOnlyRoute><PageTransition><InviteRegisterPage /></PageTransition></GuestOnlyRoute>
        } />
        <Route path="/forgot-password" element={
          <GuestOnlyRoute><PageTransition><ForgotPasswordPage /></PageTransition></GuestOnlyRoute>
        } />
        <Route path="/reset-password/:token" element={
          <GuestOnlyRoute><PageTransition><ResetPasswordPage /></PageTransition></GuestOnlyRoute>
        } />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <PageTransition>
                <DashboardPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute adminOnly>
              <PageTransition>
                <AdminPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route path="/repositories" element={<ProtectedRoute><PageTransition><StudentRepositoriesPage /></PageTransition></ProtectedRoute>} />
        <Route
          path="/repo/:slug/*"
          element={
            <ProtectedRoute>
              <PageTransition>
                <RepoPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route path="/quiz/:cardId" element={<ProtectedRoute><PageTransition><QuizPage /></PageTransition></ProtectedRoute>} />
        <Route
          path="/support"
          element={
            <ProtectedRoute permission="support" userOnly>
              <PageTransition>
                <SupportPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute permission="profile">
              <PageTransition>
                <ProfilePage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route path="/certificates" element={<ProtectedRoute permission="certificates"><PageTransition><StudentCertificatesPage /></PageTransition></ProtectedRoute>} />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute permission="notifications">
              <PageTransition>
                <NotificationsPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route path="/my-audit-logs" element={<ProtectedRoute permission="audit"><PageTransition><MyAuditLogsPage /></PageTransition></ProtectedRoute>} />
        <Route
          path="/courses/:courseId/:section"
          element={
            <ProtectedRoute courseSection>
              <PageTransition>
                <CardsPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route
          path="/:section"
          element={
            <ProtectedRoute courseSection>
              <PageTransition>
                <CardsPage />
              </PageTransition>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <div className="cyber-grid" />
          <Navbar />
          <AnimatedRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
