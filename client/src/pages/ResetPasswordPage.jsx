import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

/**
 * ResetPasswordPage
 *
 * Reads the 64-char hex token from the URL param (/reset-password/:token).
 * Validates password client-side (same real-time checklist as InviteRegisterPage)
 * before submission to give instant feedback.
 *
 * On success: shows explicit "Go to Login" button — no auto-redirect (LOW-01 fix pattern).
 * On expired/invalid token: shows a clear error with link to request a new one.
 */
export default function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [tokenValid, setTokenValid] = useState(true); // Optimistic: assume valid until server says otherwise

  // ── Token format guard (client-side only — actual validation is server-side) ──
  useEffect(() => {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      setTokenValid(false);
      setError('Invalid reset link. The URL appears to be malformed or incomplete.');
    }
  }, [token]);

  // ── Real-time password policy validation (mirrors InviteRegisterPage) ──────
  const passwordRules = [
    { id: 'len', label: 'At least 8 characters', pass: password.length >= 8 },
    { id: 'upper', label: 'At least 1 uppercase letter (A–Z)', pass: /[A-Z]/.test(password) },
    { id: 'lower', label: 'At least 1 lowercase letter (a–z)', pass: /[a-z]/.test(password) },
    { id: 'digit', label: 'At least 1 number (0–9)', pass: /\d/.test(password) },
    { id: 'special', label: 'At least 1 special character (!@#$%^&…)', pass: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password) },
    { id: 'match', label: 'Passwords match', pass: password.length > 0 && password === confirmPassword },
  ];
  const passwordValid = passwordRules.every((r) => r.pass);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!passwordValid) {
      const failing = passwordRules.find((r) => !r.pass);
      setError(failing?.label || 'Password does not meet all requirements.');
      return;
    }

    setSubmitting(true);
    try {
      // AUDIT FIX-4: Token sent in body (not URL) to prevent it from appearing
      // in server access logs and reverse proxy logs.
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        // Token expired / invalid / already used — server returns 400
        if (res.status === 400) {
          setTokenValid(false);
        }
        throw new Error(data.message || 'Password reset failed. Please try again.');
      }

      setSuccess(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Success State ─────────────────────────────────────────────────────────
  if (success) {
    return (
      <div className="auth-layout">
        <div className="auth-box">
          <div className="auth-header">
            <div className="auth-icon" style={{ background: 'rgba(52,211,153,0.15)', border: '1px solid var(--success)' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--success)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <h1 className="auth-title">Password Reset</h1>
            <p className="auth-subtitle">Password updated</p>
          </div>

          <div className="animate-fade-in" style={{ textAlign: 'center', padding: '0.5rem 0 1.5rem' }}>
            <div style={{
              background: 'rgba(52,211,153,0.06)',
              border: '1px solid rgba(52,211,153,0.2)',
              borderRadius: 'var(--r-md)',
              padding: '1.25rem 1.5rem',
              marginBottom: '2rem',
              textAlign: 'left',
            }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-300)', lineHeight: 1.7, margin: '0 0 0.6rem' }}>
                Your password has been updated and your existing sessions have been closed. For your security, your account is now locked until an administrator unlocks it.
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-400)', margin: 0 }}>
                Contact the administrator using your registered email address. If you no longer have access to that email or need to change it, the administrator must help you.
              </p>
            </div>

            <Button
              id="btn-go-to-login-after-reset"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              onClick={() => navigate('/login')}
            >
              Return to Login
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── Invalid / Expired Token State ─────────────────────────────────────────
  if (!tokenValid) {
    return (
      <div className="auth-layout">
        <div className="auth-box">
          <div className="auth-header">
            <div className="auth-icon" style={{ background: 'var(--accent-primary-dim)', border: '1px solid rgba(239,68,68,0.3)' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h1 className="auth-title">Link Expired</h1>
            <p className="auth-subtitle">Reset token invalid or burned</p>
          </div>

          <div className="animate-fade-in">
            <div style={{
              background: 'rgba(239,68,68,0.05)',
              border: '1px solid rgba(239,68,68,0.25)',
              borderRadius: 'var(--r-md)',
              padding: '1.25rem 1.5rem',
              marginBottom: '2rem',
            }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-300)', lineHeight: 1.7, margin: '0 0 0.6rem' }}>
                {error || 'This reset link has expired or has already been used.'}
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-400)', margin: 0 }}>
                Reset links are valid for <strong style={{ color: 'var(--text-300)' }}>1 hour</strong> and
                can only be used once. Request a new link to continue.
              </p>
            </div>

            <Button
              id="btn-request-new-reset"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              onClick={() => navigate('/forgot-password')}
            >
              Request New Reset Link
            </Button>

            <div style={{ textAlign: 'center', marginTop: '1rem' }}>
              <button
                type="button"
                id="btn-back-to-login-from-reset"
                onClick={() => navigate('/login')}
                style={{
                  background: 'none', border: 'none',
                  color: 'var(--text-400)', fontSize: '0.85rem',
                  cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                Back to Login
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Reset Form ────────────────────────────────────────────────────────────
  return (
    <div className="auth-layout">
      <div className="auth-box">
        <div className="auth-header">
          <div className="auth-icon" style={{ background: 'var(--bg-2)' }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <h1 className="auth-title">New Password</h1>
          <p className="auth-subtitle">Initialize new identity cipher</p>
        </div>

        {/* ── Error Banner ── */}
        {error && (
          <div
            className="animate-fade-in"
            style={{
              marginBottom: '1.5rem', padding: '1rem',
              borderRadius: 'var(--r-md)',
              background: 'var(--accent-primary-dim)',
              border: '1px solid rgba(239,68,68,0.2)',
              display: 'flex', gap: '0.75rem',
            }}
          >
            <span style={{ color: 'var(--accent-primary)', marginTop: '0.1rem' }}>⚠</span>
            <p style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              {error}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} id="reset-password-form" className="animate-fade-in">
          {/* New Password */}
          <div style={{ marginBottom: '1rem' }}>
            <Input
              label="New Identity Cipher (Password)"
              id="reset-password"
              type="password"
              placeholder="Strong passphrase required..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoFocus
            />
          </div>

          {/* Confirm Password */}
          <div style={{ marginBottom: '1.25rem' }}>
            <Input
              label="Confirm New Cipher (Repeat Password)"
              id="reset-confirm-password"
              type="password"
              placeholder="Repeat passphrase exactly..."
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          {/* ── Real-time Password Policy Checklist ── */}
          {password.length > 0 && (
            <div style={{
              background: 'var(--bg-0)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-md)',
              padding: '0.9rem 1rem',
              marginBottom: '1.5rem',
            }}>
              <p style={{ fontSize: '0.72rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.6rem', fontWeight: 600 }}>
                Password Requirements
              </p>
              {passwordRules.map((rule) => (
                <div key={rule.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
                  <span style={{
                    width: 16, height: 16, borderRadius: '50%',
                    background: rule.pass ? 'var(--success)' : 'var(--bg-2)',
                    border: `1px solid ${rule.pass ? 'var(--success)' : 'var(--border)'}`,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0, fontSize: 10, color: 'white',
                    transition: 'all 0.2s',
                  }}>
                    {rule.pass ? '✓' : ''}
                  </span>
                  <span style={{ fontSize: '0.8rem', color: rule.pass ? 'var(--success)' : 'var(--text-400)', transition: 'color 0.2s' }}>
                    {rule.label}
                  </span>
                </div>
              ))}
            </div>
          )}

          <Button
            id="btn-submit-new-password"
            type="submit"
            variant="primary"
            style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
            loading={submitting}
            disabled={submitting || (password.length > 0 && !passwordValid)}
          >
            Update Password
          </Button>

          <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
            <button
              type="button"
              id="btn-cancel-reset"
              onClick={() => navigate('/login')}
              style={{
                background: 'none', border: 'none',
                color: 'var(--text-400)', fontSize: '0.85rem',
                cursor: 'pointer', textDecoration: 'underline',
              }}
            >
              Cancel — Return to Login
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
