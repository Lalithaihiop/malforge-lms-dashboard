import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

/**
 * ForgotPasswordPage
 *
 * SECURITY NOTE:
 * The server always returns a generic 200 response regardless of whether the
 * email is registered. This page mirrors that — showing only the generic
 * success message and never confirming or denying email existence.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await res.json();

      // The server always returns 200 whether the email exists or not.
      // Show success state regardless — never reveal email existence to the UI.
      if (res.ok) {
        setSent(true);
        return;
      }

      // Rate-limit or validation error — show the server message.
      throw new Error(data.message || 'Request failed. Please try again.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <div className="auth-box">
        {/* ── Header ── */}
        <div className="auth-header">
          {sent ? (
            <>
              <div className="auth-icon" style={{ background: 'rgba(52, 211, 153, 0.15)', border: '1px solid var(--success)' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--success)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <polyline points="22,6 12,13 2,6" />
                </svg>
              </div>
              <h1 className="auth-title">Check Your Inbox</h1>
              <p className="auth-subtitle">Reset instructions dispatched</p>
            </>
          ) : (
            <>
              <div className="auth-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 9.9-1" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
              </div>
              <h1 className="auth-title">Password Reset</h1>
              <p className="auth-subtitle">Dispatch a secure recovery link</p>
            </>
          )}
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

        {/* ── Success State ── */}
        {sent ? (
          <div className="animate-fade-in" style={{ textAlign: 'center' }}>
            <div style={{
              background: 'rgba(52,211,153,0.06)',
              border: '1px solid rgba(52,211,153,0.2)',
              borderRadius: 'var(--r-md)',
              padding: '1.25rem 1.5rem',
              marginBottom: '2rem',
              textAlign: 'left',
            }}>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-300)', lineHeight: 1.7, margin: 0 }}>
                If <strong style={{ color: 'var(--text-100)' }}>{email}</strong> is associated with a MalForge
                account, a reset link has been dispatched to that address.
              </p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-400)', marginTop: '0.75rem', marginBottom: 0 }}>
                The link expires in <strong style={{ color: 'var(--text-300)' }}>1 hour</strong>. Check your spam
                folder if it does not arrive within a few minutes.
              </p>
            </div>

            <Button
              id="btn-back-to-login"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              onClick={() => navigate('/login')}
            >
              Return to Login
            </Button>

            <div style={{ marginTop: '1rem' }}>
              <button
                type="button"
                id="btn-resend-reset"
                onClick={() => { setSent(false); setEmail(''); setError(''); }}
                style={{
                  background: 'none', border: 'none',
                  color: 'var(--text-400)', fontSize: '0.85rem',
                  cursor: 'pointer', textDecoration: 'underline',
                }}
              >
                Use a different email address
              </button>
            </div>
          </div>
        ) : (
          /* ── Request Form ── */
          <form onSubmit={handleSubmit} id="forgot-password-form" className="animate-fade-in">
            <div style={{ marginBottom: '1.5rem', padding: '1rem', borderRadius: 'var(--r-md)', background: 'var(--bg-0)', border: '1px solid var(--border)' }}>
              <p style={{ fontSize: '0.88rem', color: 'var(--text-300)', lineHeight: 1.65, margin: 0 }}>
                Enter the email address associated with your account. A time-limited
                reset link will be sent if a matching account is found. Password resets
                require an administrator to unlock the account before you can sign in.
              </p>
            </div>

            <Input
              label="Registered Email Address"
              id="forgot-email"
              type="email"
              placeholder="your@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
            <div style={{ marginBottom: '2rem' }} />

            <Button
              id="btn-request-reset"
              type="submit"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              loading={submitting}
            >
              Dispatch Reset Link
            </Button>

            <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
              <p style={{ color: 'var(--text-500)', fontSize: '0.78rem', lineHeight: 1.6, margin: '0 0 0.75rem' }}>
                Need to change your registered email address or can’t access it? Contact the administrator; email changes can’t be made through password recovery.
              </p>
              <button
                type="button"
                id="btn-back-to-login-2"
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
          </form>
        )}
      </div>
    </div>
  );
}
