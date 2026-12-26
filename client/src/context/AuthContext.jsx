import { createContext, useContext, useState, useEffect, useCallback } from 'react';

const AuthContext = createContext(null);

// Vite and Vercel proxy /api to keep session cookies on the client origin.
const API = '/api';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeCourse, setActiveCourseState] = useState(() => {
    return localStorage.getItem('malforge_active_course') || 'windows';
  });

  // Ensure activeCourse is valid for current user's enrollments
  useEffect(() => {
    if (user?.role === 'admin') return;
    if (user?.enrolledCourses && user.enrolledCourses.length > 0) {
      if (!user.enrolledCourses.includes(activeCourse)) {
        const fallback = user.enrolledCourses[0];
        setActiveCourseState(fallback);
        localStorage.setItem('malforge_active_course', fallback);
      }
    }
  }, [user, activeCourse]);

  const setActiveCourse = (courseId) => {
    const c = (courseId || 'windows').toLowerCase();
    setActiveCourseState(c);
    localStorage.setItem('malforge_active_course', c);
  };

  const syncActiveCourseWithUser = (userData) => {
    if (userData?.enrolledCourses && userData.enrolledCourses.length > 0) {
      const stored = localStorage.getItem('malforge_active_course');
      if (!stored || !userData.enrolledCourses.includes(stored)) {
        const fallback = userData.enrolledCourses[0];
        setActiveCourseState(fallback);
        localStorage.setItem('malforge_active_course', fallback);
      }
    }
  };

  // On mount, verify stored HTTPOnly cookie session silently
  useEffect(() => {
    fetch(`${API}/auth/me`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        setUser(data.user);
        syncActiveCourseWithUser(data.user);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Sign-in service unavailable (HTTP ' + res.status + '). Please try again later.');
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Login failed');

    // Return the data which contains { mfaRequired, mfaSetupRequired, tempToken }
    return data;
  };

  // Explicitly called from the MFA component once standard cookie is established
  const completeMfaLogin = (userData) => {
    setUser(userData);
    syncActiveCourseWithUser(userData);
  };

  const logout = async () => {
    await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' });
    setUser(null);
    localStorage.removeItem('malforge_active_course');
  };

  const toggleProgress = async (cardId) => {
    if (!user) return;
    try {
      const res = await authFetch(`/cards/${cardId}/progress`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to toggle progress');

      setUser(prev => ({
        ...prev,
        completedCards: data.completedCards
      }));
      return data;
    } catch (err) {
      console.error('Progress toggle error:', err);
      throw err;
    }
  };

  // MEDIUM-01 — Memoized with useCallback so it's stable in dependency arrays
  const authFetch = useCallback(
    async (url, options = {}) => {
      const res = await fetch(`${API}${url}`, {
        ...options,
        credentials: 'include', // Mandate Secure HTTPOnly Session Cookies
        headers: {
          'Content-Type': 'application/json',
          ...options.headers,
        },
      });

      // Auto-logout on 401 (expired/invalid cookie)
      if (res.status === 401) {
        setUser(null);
      }

      // Auto-logout on 403 ACCOUNT_INACTIVE (admin deactivated this user)
      if (res.status === 403) {
        const data = await res.clone().json().catch(() => ({}));
        if (data.code === 'ACCOUNT_INACTIVE') {
          setUser(null);
        }
      }

      return res;
    },
    []
  );

  const markCardCompleted = (cardId) => {
    if (!cardId) return;
    setUser(prev => {
      if (!prev) return prev;
      const current = prev.completedCards || [];
      const idStr = cardId.toString();
      if (current.some(id => id.toString() === idStr)) return prev;
      return {
        ...prev,
        completedCards: [...current, cardId]
      };
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        activeCourse,
        setActiveCourse,
        login,
        completeMfaLogin,
        logout,
        authFetch,
        toggleProgress,
        markCardCompleted,
        isAdmin: user?.role === 'admin'
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
