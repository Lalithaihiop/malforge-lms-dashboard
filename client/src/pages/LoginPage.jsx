import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';

export default function LoginPage() {
  const [view, setView] = useState('LOGIN'); // LOGIN, MFA_SETUP, MFA_VERIFY

  // Login State
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);

  // MFA State
  const [tempToken, setTempToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [backupCodesArr, setBackupCodesArr] = useState([]);
  const [pendingUser, setPendingUser] = useState(null);

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { login, completeMfaLogin } = useAuth();
  const navigate = useNavigate();

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login(email, password);

      if (data.mfaSetupRequired || data.mfaRequired) {
        setTempToken(data.tempToken);

        if (data.mfaSetupRequired) {
          setView('MFA_SETUP');
          await loadMfaSetup(data.tempToken);
        } else {
          setView('MFA_VERIFY');
        }
      } else {
        // Fallback for bypassed MFA testing
        completeMfaLogin(data.user);
        navigate('/');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadMfaSetup = async (token) => {
    setLoading(true);
    try {
      // Must hit API exactly via proxy or URL
      const res = await fetch('/api/auth/mfa/setup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to initialize MFA');
      setQrCodeUrl(data.qrCodeUrl);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/mfa/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tempToken}`
        },
        body: JSON.stringify({ code: mfaCode })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Invalid authenticator code');

      // Cookie is successfully dropped by server, authenticate app level
      if (data.backupCodes && data.backupCodes.length > 0) {
        setBackupCodesArr(data.backupCodes);
        setPendingUser(data.user);
        setView('MFA_BACKUP_SHOW');
      } else {
        completeMfaLogin(data.user);
        navigate('/');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRecoverSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/mfa/recover', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tempToken}`
        },
        body: JSON.stringify({ code: mfaCode })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Invalid backup code');

      if (data.remainingCodes !== undefined && data.remainingCodes <= 2) {
        window.alert(`CRITICAL WARNING: You only have ${data.remainingCodes} backup code(s) remaining!\n\nPlease go to your Dashboard Security Settings to regenerate your authenticator as soon as possible to avoid permanent lockout.`);
      }

      completeMfaLogin(data.user);
      navigate('/');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-layout auth-login-layout">
      <div className={`auth-box ${view === 'LOGIN' ? 'auth-login-card' : 'auth-flow-card'}`}>
        <div className="auth-brand-lockup">
          <img className="auth-logo-image" src="/images/malforge-black%20logo.png" alt="MalForge" />
        </div>

        <div className="auth-header">
          {view === 'LOGIN' ? (
            <>
              <h1 className="auth-title">Sign in to LMS</h1>
              <p className="auth-subtitle">Access your technical certifications, safety programs, and training modules.</p>
            </>
          ) : view === 'MFA_BACKUP_SHOW' ? (
            <>
              <div className="auth-icon" style={{ background: 'var(--accent-primary)' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="M12 8v4"></path><path d="M12 16h.01"></path></svg>
              </div>
              <h1 className="auth-title">Critical Step</h1>
              <p className="auth-subtitle">Save Recovery Codes</p>
            </>
          ) : view === 'MFA_RECOVER' ? (
            <>
              <div className="auth-icon" style={{ background: 'var(--text-300)' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--bg-0)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 2v6h-6"></path><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path><path d="M3 2v6h6"></path></svg>
              </div>
              <h1 className="auth-title">Disaster Recovery</h1>
              <p className="auth-subtitle">Use Backup Code</p>
            </>
          ) : (
            <>
              <div className="auth-icon" style={{ background: 'var(--success)' }}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>
              </div>
              <h1 className="auth-title">Security Check</h1>
              <p className="auth-subtitle">{view === 'MFA_SETUP' ? 'Multi-Factor Device Association' : 'Two-Factor Authentication'}</p>
            </>
          )}
        </div>

        {error && (
          <div style={{ marginBottom: '1.5rem', padding: '1rem', borderRadius: 'var(--r-md)', background: 'var(--accent-primary-dim)', border: '1px solid rgba(239, 68, 68, 0.2)', display: 'flex', gap: '0.75rem' }} className="animate-fade-in">
            <span style={{ color: 'var(--accent-primary)', marginTop: '0.1rem' }}>⚠</span>
            <p style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{error}</p>
          </div>
        )}

        {view === 'LOGIN' && (
          <>
          <form onSubmit={handleLoginSubmit} id="login-form" className="animate-fade-in">
            <div className="login-field form-group">
              <label className="form-label" htmlFor="login-email">WORK EMAIL</label>
              <div className="login-input-wrap">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></svg>
                <input
                  className="form-input"
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="technician@malforge-group.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="login-field form-group">
              <div className="login-label-row">
                <label className="form-label" htmlFor="login-password">PASSWORD</label>
                <button
                  type="button"
                  id="btn-forgot-password"
                  onClick={() => navigate('/forgot-password')}
                >
                  Forgot password?
                </button>
              </div>
              <div className="login-input-wrap">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg>
                <input
                  className="form-input"
                  id="login-password"
                  name="password"
                  type={passwordVisible ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  className="login-password-toggle"
                  type="button"
                  onClick={() => setPasswordVisible((visible) => !visible)}
                  aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                  aria-pressed={passwordVisible}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {passwordVisible ? (
                      <><path d="M3 3l18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.2A11 11 0 0 1 12 5c5.5 0 9 7 9 7a15 15 0 0 1-3.1 3.8M6.2 6.2C3.9 7.7 2 12 2 12s3.5 7 10 7a10 10 0 0 0 3-.5" /></>
                    ) : (
                      <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>
                    )}
                  </svg>
                </button>
              </div>
            </div>

            <label className="login-remember">
              <input type="checkbox" />
              <span>Remember this workstation</span>
            </label>

            <Button
              type="submit"
              variant="primary"
              loading={loading}
              id="btn-login"
            >
              Sign In <span aria-hidden="true">→</span>
            </Button>
          </form>
          <div className="login-security-footer">
            <span>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="m9 12 2 2 4-4" /></svg>
              Authorized plant personnel only
            </span>
            <span>IT Support</span>
          </div>
          </>
        )}

        {(view === 'MFA_SETUP' || view === 'MFA_VERIFY') && (
          <form onSubmit={handleMfaSubmit} id="mfa-form" className="animate-fade-in">
            {view === 'MFA_SETUP' && (
              <div style={{ marginBottom: '2rem', textAlign: 'center', background: 'var(--bg-0)', padding: '1.5rem', borderRadius: 'var(--r-lg)', border: '1px solid var(--border)' }}>
                <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', marginBottom: '1rem' }}>
                  A strict security policy is enforcing multi-factor enrollment. Scan this QR code with Google Authenticator or Authy to bind your device.
                </p>
                {qrCodeUrl ? (
                  <img src={qrCodeUrl} alt="MFA QR Code" style={{ margin: '0 auto', borderRadius: 'var(--r-sm)', border: '4px solid white' }} />
                ) : (
                  <div className="skeleton" style={{ width: '160px', height: '160px', margin: '0 auto' }}></div>
                )}
              </div>
            )}

            <Input
              label="Authenticator Code"
              id="mfa-code"
              type="text"
              placeholder="123456"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              autoFocus
              style={{ textAlign: 'center', letterSpacing: '0.5em', fontSize: '1.25rem', fontFamily: 'var(--font-mono)' }}
            />
            <div style={{ marginBottom: '2rem' }}></div>

            <Button
              type="submit"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              loading={loading}
              id="btn-verify"
            >
              Verify Session
            </Button>

            {view === 'MFA_VERIFY' && (
              <div style={{ textAlign: 'center', marginTop: '1.2rem' }}>
                <button type="button" onClick={() => setView('MFA_RECOVER')} style={{ background: 'none', border: 'none', color: 'var(--text-400)', fontSize: '0.85rem', cursor: 'pointer', textDecoration: 'underline' }}>
                  I lost my authenticator device
                </button>
              </div>
            )}
          </form>
        )}

        {view === 'MFA_BACKUP_SHOW' && (
          <div className="animate-fade-in" style={{ textAlign: 'center' }}>
            <div style={{ background: 'var(--accent-primary-dim)', padding: '1.25rem', borderRadius: 'var(--r-md)', border: '1px solid rgba(239, 68, 68, 0.2)', marginBottom: '1.5rem' }}>
              <p style={{ color: 'var(--accent-primary)', fontSize: '0.95rem', fontWeight: 600, marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Save These Backup Codes</p>
              <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', lineHeight: '1.5' }}>
                If you lose your authenticator device, these single-use codes are your ONLY way to access the system. They will not be shown again.
              </p>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '2rem', fontFamily: 'var(--font-mono)' }}>
              {backupCodesArr.map((code, idx) => (
                <div key={idx} style={{ background: 'var(--bg-0)', padding: '0.6rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', fontSize: '1rem', letterSpacing: '0.15em', color: 'var(--text-100)' }}>
                  {code}
                </div>
              ))}
            </div>
            <Button
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase' }}
              onClick={() => {
                completeMfaLogin(pendingUser);
                navigate('/');
              }}
            >
              I have securely stored these
            </Button>
          </div>
        )}

        {view === 'MFA_RECOVER' && (
          <form onSubmit={handleRecoverSubmit} id="recover-form" className="animate-fade-in">
            <div style={{ marginBottom: '2rem', textAlign: 'center', background: 'var(--bg-0)', padding: '1.5rem', borderRadius: 'var(--r-lg)', border: '1px solid var(--border)' }}>
              <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', lineHeight: 1.5 }}>
                Enter one of your 10-character disaster recovery backup codes to regain access.
              </p>
            </div>
            <Input
              label="Backup Code"
              id="mfa-recover-code"
              type="text"
              placeholder="ABCDEF1234"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value.replace(/[^a-fA-F0-9]/g, '').slice(0, 10).toLowerCase())}
              required
              autoFocus
              style={{ textAlign: 'center', letterSpacing: '0.3em', fontSize: '1.25rem', fontFamily: 'var(--font-mono)', textTransform: 'uppercase' }}
            />
            <div style={{ marginBottom: '2rem' }}></div>
            <Button
              type="submit"
              variant="primary"
              style={{ width: '100%', height: '48px', fontSize: '1rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}
              loading={loading}
            >
              Regain Access
            </Button>
            <div style={{ textAlign: 'center', marginTop: '1.2rem' }}>
              <button type="button" onClick={() => setView('MFA_VERIFY')} style={{ background: 'none', border: 'none', color: 'var(--text-400)', fontSize: '0.85rem', cursor: 'pointer', textDecoration: 'underline' }}>
                Back to Authenticator
              </button>
            </div>
          </form>
        )}
      </div>

      <section className="auth-brand-panel" aria-label="MalForge Academy security training">
        <img
          className="auth-forging-image"
          src="/images/malforge-forging.png"
          alt="Automated forging machinery operating in a MalForge plant"
        />
        <div className="auth-art-copy">
          <p className="auth-eyebrow"><span /> MALFORGE ACADEMY</p>
          <h2>Learn to think<br />like a <span>defender.</span></h2>
          <p className="auth-brand-description">
            Build practical security skills through hands-on labs, guided modules, and real-world scenarios.
          </p>
        </div>

        <div className="security-illustration" aria-hidden="true">
          <svg viewBox="0 0 640 480" role="presentation">
            <defs>
              <linearGradient id="screenGradient" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity=".2" />
                <stop offset="1" stopColor="#fff" stopOpacity=".05" />
              </linearGradient>
              <linearGradient id="shieldGradient" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#fff" />
                <stop offset="1" stopColor="#dbeafe" />
              </linearGradient>
            </defs>
            <g fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="2">
              <circle cx="104" cy="90" r="34" />
              <path d="M70 90h68M104 56c13 15 13 53 0 68m0-68c-13 15-13 53 0 68M81 66c13 10 33 10 46 0m-46 48c13-10 33-10 46 0" />
              <rect x="482" y="74" width="76" height="58" rx="12" />
              <path d="M500 96h40M500 108h28" />
              <circle cx="525" cy="350" r="42" />
              <path d="M508 350l12 12 23-26" strokeWidth="4" />
              <path d="M152 55h55m-27-27v55M440 202h76m-38-38v76M95 300h54m-27-27v54" />
              <circle cx="215" cy="82" r="5" fill="#fff" />
              <circle cx="430" cy="110" r="5" fill="#fff" />
              <circle cx="174" cy="364" r="5" fill="#fff" />
              <circle cx="472" cy="280" r="5" fill="#fff" />
            </g>
            <rect x="147" y="151" width="346" height="212" rx="20" fill="#07152e" stroke="#fff" strokeOpacity=".75" strokeWidth="4" />
            <rect x="164" y="168" width="312" height="178" rx="10" fill="url(#screenGradient)" />
            <path d="M203 211l-20 18 20 18m40-36 20 18-20 18m53-37-13 38" stroke="#bfdbfe" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M183 274h137m-137 18h94" stroke="#fff" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
            <path d="M278 365v38m84-38v38m-116 0h148" stroke="#fff" strokeOpacity=".75" strokeWidth="5" strokeLinecap="round" />
            <path d="M320 190c-27 13-48 15-48 15v42c0 35 22 59 48 71 26-12 48-36 48-71v-42s-21-2-48-15z" fill="url(#shieldGradient)" />
            <path d="M299 247l15 15 29-34" fill="none" stroke="#2563eb" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M119 414h400" stroke="#fff" strokeOpacity=".42" strokeWidth="2" strokeLinecap="round" />
            <path d="M454 155l10 10 19-22" fill="none" stroke="#bfdbfe" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <div className="auth-brand-highlights">
          <div><span>01</span><p>Hands-on security training</p></div>
          <div><span>02</span><p>Guided learning paths</p></div>
          <div><span>03</span><p>Practice in a safe lab environment</p></div>
        </div>
        <p className="auth-brand-footnote">PRACTICE WITH PURPOSE <span>•</span> MALFORGE ACADEMY</p>
      </section>
    </div>
  );
}
