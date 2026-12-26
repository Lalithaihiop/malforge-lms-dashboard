import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export default function InviteRegisterPage() {
  const [token, setToken] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [tokenError, setTokenError] = useState(null);

  // Form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [success, setSuccess] = useState(false);

  // HIGH-03: Real-time password policy validation
  const passwordRules = [
    { id: 'len', label: 'At least 8 characters', pass: password.length >= 8 },
    { id: 'upper', label: 'At least 1 uppercase letter (A–Z)', pass: /[A-Z]/.test(password) },
    { id: 'digit', label: 'At least 1 number (0–9)', pass: /\d/.test(password) },
    { id: 'special', label: 'At least 1 special character (!@#$%^&…)', pass: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]/.test(password) },
    { id: 'match', label: 'Passwords match', pass: password.length > 0 && password === confirmPassword },
  ];
  const passwordValid = passwordRules.every((r) => r.pass);

  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteToken = params.get('token');

    if (!inviteToken) {
      setTokenError('No cryptographic access ticket detected. Access Denied.');
      setLoading(false);
      return;
    }

    setToken(inviteToken);

    // Verify token validity and fetch strictly-bound email
    const verifyToken = async () => {
      try {
        const res = await fetch(`/api/auth/invites/verify/${inviteToken}`);
        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.message || 'Verification failed');
        }

        setVerifiedEmail(data.email);
      } catch (err) {
        setTokenError(err.message || 'Invalid or burned access ticket.');
      } finally {
        setLoading(false);
      }
    };

    verifyToken();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    // HIGH-03: Client-side validation gate — prevents mismatched or weak passwords
    // from reaching the server. Without a password reset flow, a typo = permanent lockout.
    if (!passwordValid) {
      const failing = passwordRules.find((r) => !r.pass);
      setFormError(failing?.label || 'Password does not meet all requirements.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: token,
          username,
          password
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        // Handle express validator array or generic message
        const msg = data.errors?.map((e) => e.msg).join(', ') || data.message;
        throw new Error(msg);
      }

      // LOW-01 fix: Removed unreliable setTimeout auto-redirect.
      // A 3-second timer is not reliable — it can fail silently if the browser is
      // throttled, the router is unmounted, or tab focus is lost. The user is now
      // shown an explicit button so they always have a clear, reliable path to login.
      setSuccess(true);

    } catch (err) {
      setFormError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <div style={{ textAlign: 'center' }}>
            <div className="auth-icon" style={{ margin: '0 auto 1.5rem', display: 'flex', justifyContent: 'center' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
            </div>
            <div className="spinner" style={{ margin: '2rem auto' }} />
            <p style={{ color: 'var(--text-300)', fontWeight: 500 }}>Decrypting access ticket...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-container animate-fade-in">
      <div className="auth-card" style={{ maxWidth: '420px', textAlign: 'center' }}>
        <div className="auth-icon" style={{ margin: '0 auto 1.5rem', display: 'flex', justifyContent: 'center' }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
        </div>

        <h1 className="auth-title" style={{ marginTop: '0', marginBottom: '0.25rem' }}>Network Access</h1>
        <p className="auth-subtitle" style={{ marginBottom: '2rem' }}>Authenticate your authorized perimeter ticket.</p>

        {tokenError && (
          <div className="auth-error animate-fade-in" style={{ padding: '1.5rem 1rem', textAlign: 'center', border: '1px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.05)' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 1rem' }}><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>
            <h4 style={{ color: 'var(--text-100)', marginBottom: '0.5rem', fontWeight: 600 }}>Access Violation</h4>
            <p style={{ color: 'var(--accent-primary)', fontSize: '0.9rem' }}>{tokenError}</p>
          </div>
        )}

        {success ? (
          <div className="animate-fade-in" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(52, 211, 153, 0.1)', border: '1px solid var(--success)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--success)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
            </div>
            <h3 style={{ color: 'var(--text-100)', fontSize: '1.25rem', marginBottom: '0.5rem', fontWeight: 600 }}>Authorization Successful</h3>
            <p style={{ color: 'var(--text-300)', fontSize: '0.95rem', marginBottom: '0.5rem' }}>Identity compiled. Your account is pending admin activation.</p>
            <p style={{ color: 'var(--text-400)', fontSize: '0.8rem', marginBottom: '2rem' }}>You will receive confirmation once your account is activated by an administrator.</p>
            {/* LOW-01 fix: Explicit button replaces unreliable setTimeout auto-redirect */}
            <button
              id="btn-go-to-login"
              onClick={() => navigate('/login')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.75rem 2rem',
                background: 'var(--success)',
                color: '#000',
                border: 'none',
                borderRadius: 'var(--r-md)',
                fontWeight: 700,
                fontSize: '0.95rem',
                cursor: 'pointer',
                letterSpacing: '0.03em',
                transition: 'opacity 0.2s',
              }}
              onMouseEnter={e => e.currentTarget.style.opacity = '0.85'}
              onMouseLeave={e => e.currentTarget.style.opacity = '1'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              Go to Login
            </button>
          </div>
        ) : (
          !tokenError && verifiedEmail && (
            <form onSubmit={handleSubmit} className="animate-fade-in">
              {formError && (
                <div className="auth-error animate-fade-in" style={{ padding: '1rem', textAlign: 'center', border: '1px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.05)', marginBottom: '1.25rem', borderRadius: 'var(--r-md)' }}>
                  <p style={{ color: 'var(--accent-primary)', fontSize: '0.85rem' }}>{formError}</p>
                </div>
              )}

              {/* Bound email — shows masked form from API */}
              <div style={{ marginBottom: '1.25rem' }}>
                <Input
                  label="Bound Authorized Email"
                  name="email"
                  type="text"
                  value={verifiedEmail}
                  readOnly
                  disabled
                  style={{ opacity: 0.7, background: 'var(--bg-1)', cursor: 'not-allowed', color: 'var(--text-300)' }}
                />
              </div>

              <div style={{ marginBottom: '1.25rem' }}>
                <Input
                  label="Choose Access Handle (Username)"
                  name="username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. shadow_student"
                  required
                />
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <Input
                  label="Initialize Identity Cipher (Password)"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Strong passphrase required..."
                  required
                />
              </div>

              {/* HIGH-03: Confirm password field */}
              <div style={{ marginBottom: '1.25rem' }}>
                <Input
                  label="Confirm Identity Cipher (Repeat Password)"
                  name="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat passphrase exactly..."
                  required
                />
              </div>

              {/* HIGH-03: Real-time password policy checklist */}
              {password.length > 0 && (
                <div style={{
                  background: 'var(--bg-1)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--r-md)',
                  padding: '0.9rem 1rem',
                  marginBottom: '1.5rem',
                  textAlign: 'left',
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

              <Button type="submit" variant="primary" loading={submitting} disabled={submitting || !passwordValid || !username.trim()} className="w-full">
                Verify Identity & Compile
              </Button>
            </form>
          )
        )}
      </div>
    </div>
  );
}
