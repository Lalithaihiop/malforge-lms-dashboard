import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { useSearchParams } from 'react-router-dom';
import { Camera, ShieldCheck } from 'lucide-react';

const AVATAR_PRESETS = [
  { id: 'hacker-1', label: 'Cyborg Red', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=cyborg_red' },
  { id: 'hacker-2', label: 'Operator Blue', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=operator_blue' },
  { id: 'hacker-3', label: 'Ghost White', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=ghost_white' },
  { id: 'hacker-4', label: 'Shadow Ninja', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=shadow_ninja' },
  { id: 'hacker-5', label: 'Synth Kernel', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=synth_kernel' },
  { id: 'hacker-6', label: 'Malware Hunter', url: 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=malware_hunter' },
];

export default function ProfilePage() {
  const { authFetch, user: authUser } = useAuth();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(searchParams.get('tab') === 'password' || searchParams.get('tab') === 'security' ? 'password' : 'personal');
  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    setActiveTab(requestedTab === 'password' || requestedTab === 'security' || requestedTab === 'change-password' ? 'password' : 'personal');
  }, [searchParams]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Profile data from API
  const [profileData, setProfileData] = useState(null);
  const [userData, setUserData] = useState(null);
  const [courseStats, setCourseStats] = useState(null);

  // Form edit state
  const [formData, setFormData] = useState({
    fullName: '',
    dateOfBirth: '',
    headline: '',
    bio: '',
    avatar: '',
    contact: {
      email: '',
      phone: '',
      country: '',
      location: '',
      organization: '',
      website: '',
      github: '',
      linkedin: '',
      discord: '',
      twitter: '',
    },
    preferences: {
      theme: 'dark',
      emailNotifications: true,
      securityAlerts: true,
      newsletter: false,
      preferredLanguage: 'C/C++',
      experienceLevel: 'Intermediate',
    },
  });

  // Avatar Modal State
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');

  // Password Change State
  const [passwordState, setPasswordState] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState({ type: '', text: '' });

  // Danger Zone state must be declared before the loading early return.
  const [dangerState, setDangerState] = useState({ password: '' });
  const [dangerLoading, setDangerLoading] = useState(false);
  const [dangerMessage, setDangerMessage] = useState({ type: '', text: '' });
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // MFA Device Rotation & Backup Codes State
  const [mfaRotateStep, setMfaRotateStep] = useState('idle'); // idle | step1 | step2 | done
  const [mfaRotateLoading, setMfaRotateLoading] = useState(false);
  const [mfaRotateCurrentCode, setMfaRotateCurrentCode] = useState('');
  const [mfaRotateUseBackup, setMfaRotateUseBackup] = useState(false);
  const [mfaRotateBackupCode, setMfaRotateBackupCode] = useState('');
  const [mfaRotateNewCode, setMfaRotateNewCode] = useState('');
  const [mfaRotateData, setMfaRotateData] = useState(null); // { secret, qrCodeUrl }
  const [mfaRotateBackupCodes, setMfaRotateBackupCodes] = useState([]);
  const [mfaRotateError, setMfaRotateError] = useState('');
  const [mfaRegenLoading, setMfaRegenLoading] = useState(false);
  const [mfaRegenCodes, setMfaRegenCodes] = useState([]);
  const [mfaRegenPrompt, setMfaRegenPrompt] = useState(false);
  const [mfaRegenCode, setMfaRegenCode] = useState('');
  const [mfaRegenError, setMfaRegenError] = useState('');

  // Fetch Profile and LMS details
  const fetchProfile = useCallback(async () => {
    try {
      setLoading(true);
      const res = await authFetch('/profile/me');
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to load profile');
      }

      setProfileData(data.profile);
      setUserData(data.user);
      setCourseStats(data.courseStats);

      // Populate form fields
      setFormData({
        fullName: data.profile.fullName || '',
        dateOfBirth: data.profile.dateOfBirth ? new Date(data.profile.dateOfBirth).toISOString().slice(0, 10) : '',
        headline: data.profile.headline || '',
        bio: data.profile.bio || '',
        avatar: data.profile.avatar || '',
        contact: {
          email: data.profile.contact?.email || '',
          phone: data.profile.contact?.phone || '',
          country: data.profile.contact?.country || '',
          location: data.profile.contact?.location || '',
          organization: data.profile.contact?.organization || '',
          website: data.profile.contact?.website || '',
          github: data.profile.contact?.github || '',
          linkedin: data.profile.contact?.linkedin || '',
          discord: data.profile.contact?.discord || '',
          twitter: data.profile.contact?.twitter || '',
        },
        preferences: {
          theme: data.profile.preferences?.theme || 'dark',
          emailNotifications: data.profile.preferences?.emailNotifications ?? true,
          securityAlerts: data.profile.preferences?.securityAlerts ?? true,
          newsletter: data.profile.preferences?.newsletter ?? false,
          preferredLanguage: data.profile.preferences?.preferredLanguage || 'C/C++',
          experienceLevel: data.profile.preferences?.experienceLevel || 'Intermediate',
        },
      });
    } catch (err) {
      toast.error(err.message || 'Error fetching user profile');
    } finally {
      setLoading(false);
    }
  }, [authFetch, toast]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Handle Save Profile
  const handleSaveProfile = async (e) => {
    if (e) e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const res = await authFetch('/profile/me', {
        method: 'PATCH',
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to update profile');
      }

      setProfileData(data.profile);
      setFormData((current) => ({
        ...current,
        fullName: data.profile.fullName || '',
        dateOfBirth: data.profile.dateOfBirth ? new Date(data.profile.dateOfBirth).toISOString().slice(0, 10) : '',
        headline: data.profile.headline || '',
        bio: data.profile.bio || '',
        avatar: data.profile.avatar || '',
        contact: { ...current.contact, ...(data.profile.contact || {}) },
        preferences: { ...current.preferences, ...(data.profile.preferences || {}) },
      }));
      window.dispatchEvent(new CustomEvent('malforge:profile-updated', { detail: { avatar: data.profile.avatar || '', fullName: data.profile.fullName || '' } }));
      toast.success('Profile updated successfully');
    } catch (err) {
      toast.error(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  // Handle Avatar Selection
  const handleSelectPresetAvatar = (url) => {
    setFormData((prev) => ({ ...prev, avatar: url }));
    setShowAvatarModal(false);
    toast.info('Avatar chosen. Click Save Changes to persist.');
  };

  const handleApplyCustomAvatar = () => {
    if (customAvatarUrl.trim()) {
      setFormData((prev) => ({ ...prev, avatar: customAvatarUrl.trim() }));
      setCustomAvatarUrl('');
      setShowAvatarModal(false);
      toast.info('Custom avatar applied. Click Save Changes to persist.');
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Choose a JPG, PNG, or WebP image');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Choose an image smaller than 5MB');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const image = new Image();
      image.onload = () => {
        const maxDimension = 512;
        const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const compressedAvatar = canvas.toDataURL('image/jpeg', 0.82);
        setFormData((prev) => ({ ...prev, avatar: compressedAvatar }));
        setShowAvatarModal(false);
        toast.info('Photo ready. Save your personal details to apply it.');
      };
      image.onerror = () => toast.error('This image could not be opened. Try another file.');
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Handle Password Change
  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMessage({ type: '', text: '' });

    if (passwordState.newPassword !== passwordState.confirmPassword) {
      setPasswordMessage({ type: 'error', text: 'New passwords do not match' });
      return;
    }

    if (passwordState.newPassword.length < 8) {
      setPasswordMessage({ type: 'error', text: 'Password must be at least 8 characters' });
      return;
    }
    if (passwordState.newPassword.length > 128) {
      setPasswordMessage({ type: 'error', text: 'Password must be no more than 128 characters' });
      return;
    }
    if (!/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?])/.test(passwordState.newPassword)) {
      setPasswordMessage({ type: 'error', text: 'Use uppercase and lowercase letters, a number, and a special character.' });
      return;
    }

    setPasswordLoading(true);
    try {
      const res = await authFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: passwordState.currentPassword,
          newPassword: passwordState.newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Password change failed');
      }

      toast.success('Password changed successfully. All other sessions logged out.');
      setPasswordMessage({ type: 'success', text: 'Password changed successfully.' });
      setPasswordState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setPasswordMessage({ type: 'error', text: err.message || 'Failed to update password' });
    } finally {
      setPasswordLoading(false);
    }
  };

  // Handle MFA Cycle Step 1 â€” verify current device or backup code, get new QR
  const handleMfaCycle = async (e) => {
    e.preventDefault();
    setMfaRotateError('');
    setMfaRotateLoading(true);
    try {
      const payload = mfaRotateUseBackup
        ? { backupCode: mfaRotateBackupCode }
        : { currentCode: mfaRotateCurrentCode };
      const res = await authFetch('/auth/mfa/cycle', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to initiate MFA rotation');
      setMfaRotateData({ secret: data.secret, qrCodeUrl: data.qrCodeUrl });
      setMfaRotateCurrentCode('');
      setMfaRotateBackupCode('');
      setMfaRotateStep('step2');
    } catch (err) {
      setMfaRotateError(err.message || 'Rotation failed. Check your code and try again.');
    } finally {
      setMfaRotateLoading(false);
    }
  };

  // Handle MFA Cycle Step 2 â€” confirm new device, receive new backup codes
  const handleMfaCycleVerify = async (e) => {
    e.preventDefault();
    setMfaRotateError('');
    setMfaRotateLoading(true);
    try {
      const res = await authFetch('/auth/mfa/cycle-verify', {
        method: 'POST',
        body: JSON.stringify({ code: mfaRotateNewCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to confirm new authenticator');
      setMfaRotateBackupCodes(data.backupCodes || []);
      setMfaRotateNewCode('');
      setMfaRotateData(null);
      setMfaRotateStep('done');
      toast.success('Authenticator device rotated successfully. Save your new backup codes!');
    } catch (err) {
      setMfaRotateError(err.message || 'Verification failed. Scan the QR again and try.');
    } finally {
      setMfaRotateLoading(false);
    }
  };

  const handleRegenerateBackupCodes = async (e) => {
    e.preventDefault();
    setMfaRegenError('');
    setMfaRegenLoading(true);
    try {
      const res = await authFetch('/auth/mfa/backup-codes/regenerate', {
        method: 'POST',
        body: JSON.stringify({ currentCode: mfaRegenCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to regenerate backup codes');
      setMfaRegenCodes(data.backupCodes || []);
      setMfaRegenCode('');
      setMfaRegenPrompt(false);
      toast.success('Backup codes regenerated successfully! Store them in a safe place.');
    } catch (err) {
      setMfaRegenError(err.message || 'Failed to regenerate backup codes.');
    } finally {
      setMfaRegenLoading(false);
    }
  };

  const resetMfaRotateFlow = () => {
    setMfaRotateStep('idle');
    setMfaRotateCurrentCode('');
    setMfaRotateBackupCode('');
    setMfaRotateUseBackup(false);
    setMfaRotateNewCode('');
    setMfaRotateData(null);
    setMfaRotateBackupCodes([]);
    setMfaRotateError('');
  };

  // â”€â”€ DANGER ZONE: Deactivate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleDeactivate = async (e) => {
    e.preventDefault();
    setDangerLoading(true);
    setDangerMessage({ type: '', text: '' });
    try {
      const res = await authFetch('/auth/deactivate', {
        method: 'POST',
        body: JSON.stringify({ password: dangerState.password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Deactivation failed');
      toast.success('Account deactivated. You have been logged out.');
      setDangerMessage({ type: 'success', text: 'Account deactivated successfully.' });
      setDangerState({ password: '' });
    } catch (err) {
      setDangerMessage({ type: 'error', text: err.message || 'Failed to deactivate account' });
    } finally {
      setDangerLoading(false);
    }
  };

  // â”€â”€ DANGER ZONE: Permanent Delete â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDangerLoading(true);
    setDangerMessage({ type: '', text: '' });
    try {
      const res = await authFetch('/auth/delete-account', {
        method: 'POST',
        body: JSON.stringify({ password: dangerState.password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Account deletion failed');
      toast.success('Account permanently deleted.');
      setDangerMessage({ type: 'success', text: 'Account and all data permanently deleted.' });
      setDangerState({ password: '' });
    } catch (err) {
      setDangerMessage({ type: 'error', text: err.message || 'Failed to delete account' });
    } finally {
      setDangerLoading(false);
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'â€”';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? 'â€”' : d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateStr) => {
    if (!dateStr) return 'Never';
    const d = new Date(dateStr);
    return isNaN(d.getTime()) ? 'â€”' : d.toLocaleString();
  };

  if (loading) {
    return (
      <div className="page flex-center" style={{ minHeight: '60vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="spinner" style={{ margin: '0 auto 1.5rem' }} />
          <p style={{ color: 'var(--text-300)' }}>Loading User Profile Dashboard...</p>
        </div>
      </div>
    );
  }

  const user = userData || authUser || {};
  const avatarUrl = formData.avatar || (user?.username ? `https://api.dicebear.com/7.x/bottts-neutral/svg?seed=${encodeURIComponent(user.username)}` : 'https://api.dicebear.com/7.x/bottts-neutral/svg?seed=user');

  const tabs = [
    { id: 'personal', label: 'Personal Details', icon: 'ðŸ“' },
    { id: 'password', label: 'Change Password', icon: 'ðŸ”’' },
  ];

  return (
    <div className="page animate-fade-in" style={{ maxWidth: '1280px', margin: '0 auto', paddingBottom: '4rem' }}>
      <header className="profile-settings-header screen-heading">
        <div><h1>Profile settings</h1><p>Update your personal details or change your password.</p></div>
      </header>

      {/* â”€â”€ TAB CONTENT â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      <AnimatePresence mode="wait">
        {/* â”€â”€ PROFILE TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {(activeTab === 'personal' || activeTab === 'password') && (
          <motion.div
            key="profile"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="profile-settings-content"
          >
            {activeTab === 'personal' && <div className="profile-settings-card">
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                Personal Details
              </h3>
              <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                Update your personal information.
              </p>
              <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                <div className="profile-photo-editor">
                  <img src={avatarUrl} alt="Your profile" className="profile-photo-preview" />
                  <div><strong>Profile photo</strong><p>Choose a photo that helps others recognize you.</p><Button type="button" variant="secondary" onClick={() => setShowAvatarModal(true)}><Camera size={16} /> Change photo</Button></div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                  <Input
                    label="Full Name"
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="Enter your full name"
                    required
                  />
                  <Input
                    label="Username"
                    value={user?.username || ''}
                    disabled
                    style={{ opacity: 0.6, cursor: 'not-allowed' }}
                  />
                  <Input
                    label="Email"
                    value={user?.email || ''}
                    disabled
                    style={{ opacity: 0.6, cursor: 'not-allowed' }}
                  />
                  <Input
                    label="Date of Birth"
                    type="date"
                    value={formData.dateOfBirth}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                  />
                  <Input
                    label="Professional Headline"
                    value={formData.headline}
                    onChange={(e) => setFormData({ ...formData, headline: e.target.value })}
                    placeholder="e.g. Security Researcher"
                  />
                  <Input
                    label="Phone Number"
                    value={formData.contact.phone}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, phone: e.target.value } })}
                    placeholder="+1 (555) 019-2834"
                  />
                  <Input
                    label="Country"
                    value={formData.contact.country}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, country: e.target.value } })}
                    placeholder="e.g. United States"
                    autoComplete="country-name"
                  />
                  <Input
                    label="Location / Region"
                    value={formData.contact.location}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, location: e.target.value } })}
                    placeholder="e.g. Austin, TX or Remote"
                  />
                  <Input
                    label="Organization / Company"
                    value={formData.contact.organization}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, organization: e.target.value } })}
                    placeholder="e.g. Cyber Defense Labs"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Bio</label>
                  <textarea
                    rows={3}
                    className="form-input"
                    value={formData.bio}
                    onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                    placeholder="Tell us about yourself..."
                    style={{ resize: 'vertical' }}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Button type="submit" variant="primary" loading={saving}>
                    Save changes
                  </Button>
                </div>
              </form>
            </div>}

            {activeTab === 'password' && <div className="profile-settings-card profile-password-card">
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                Update your password
              </h3>
              <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                Update your password to keep your account secure. All other sessions will be logged out.
              </p>
              {passwordMessage.text && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--r-md)',
                    marginBottom: '1.25rem',
                    background: passwordMessage.type === 'error' ? 'var(--accent-primary-dim)' : 'var(--success-dim)',
                    color: passwordMessage.type === 'error' ? 'var(--accent-primary)' : 'var(--success)',
                    border: `1px solid ${passwordMessage.type === 'error' ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
                    fontSize: '0.88rem',
                  }}
                >
                  {passwordMessage.text}
                </div>
              )}
              <form onSubmit={handleChangePassword} style={{ maxWidth: '480px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <Input
                  label="Current Password"
                  type="password"
                  value={passwordState.currentPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                  required
                />
                <Input
                  label="New Password"
                  type="password"
                  value={passwordState.newPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, newPassword: e.target.value })}
                  placeholder="Min 8 chars"
                  required
                />
                <Input
                  label="Confirm New Password"
                  type="password"
                  value={passwordState.confirmPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, confirmPassword: e.target.value })}
                  placeholder="Confirm new password"
                  required
                />
                <Button type="submit" variant="primary" loading={passwordLoading} style={{ alignSelf: 'flex-start' }}>
                  Update Password
                </Button>
              </form>
            </div>}
          </motion.div>
        )}
        {activeTab === 'danger' && (
          <motion.div
            key="danger"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}
          >
            {/* Deactivate Card */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>Deactivate Account</h3>
                  <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', maxWidth: '600px' }}>
                    Temporarily suspend your account. Your profile, enrolled courses, and progress are preserved. You can reactivate by logging back in or contacting an administrator.
                  </p>
                </div>
                <Badge variant="warning">Reversible</Badge>
              </div>

              {showDeactivateConfirm ? (
                <form onSubmit={handleDeactivate} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '420px' }}>
                  {dangerMessage.text && dangerMessage.type === 'error' && (
                    <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'var(--accent-primary-dim)', color: 'var(--accent-primary)', border: '1px solid rgba(239,68,68,0.3)', fontSize: '0.88rem' }}>
                      âš ï¸ {dangerMessage.text}
                    </div>
                  )}
                  {dangerMessage.text && dangerMessage.type === 'success' && (
                    <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'var(--success-dim)', color: 'var(--success)', border: '1px solid rgba(16,185,129,0.3)', fontSize: '0.88rem' }}>
                      âœ“ {dangerMessage.text}
                    </div>
                  )}
                  <Input
                    label="Confirm Password"
                    type="password"
                    value={dangerState.password}
                    onChange={(e) => setDangerState({ password: e.target.value })}
                    placeholder="Enter your password to confirm"
                    required
                  />
                  <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <Button type="submit" variant="danger" loading={dangerLoading}>
                      Yes, Deactivate
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => { setShowDeactivateConfirm(false); setDangerMessage({ type: '', text: '' }); setDangerState({ password: '' }); }}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <Button variant="secondary" onClick={() => setShowDeactivateConfirm(true)}>
                  Deactivate Account
                </Button>
              )}
            </div>

            {/* Permanent Delete Card */}
            <div style={{ background: 'var(--bg-1)', border: '2px solid var(--accent-primary)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', color: 'var(--accent-primary)', marginBottom: '0.5rem' }}>Permanently Delete Account</h3>
                  <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', maxWidth: '600px' }}>
                    Irreversibly purge your account, profile, enrolled courses, completed modules, certifications, and all associated data. This action cannot be undone.
                  </p>
                </div>
                <Badge variant="danger">Irreversible</Badge>
              </div>

              {showDeleteConfirm ? (
                <form onSubmit={handleDeleteAccount} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '420px' }}>
                  {dangerMessage.text && dangerMessage.type === 'error' && (
                    <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'var(--accent-primary-dim)', color: 'var(--accent-primary)', border: '1px solid rgba(239,68,68,0.3)', fontSize: '0.88rem' }}>
                      âš ï¸ {dangerMessage.text}
                    </div>
                  )}
                  {dangerMessage.text && dangerMessage.type === 'success' && (
                    <div style={{ padding: '0.75rem', borderRadius: 'var(--r-md)', background: 'var(--success-dim)', color: 'var(--success)', border: '1px solid rgba(16,185,129,0.3)', fontSize: '0.88rem' }}>
                      âœ“ {dangerMessage.text}
                    </div>
                  )}
                  <Input
                    label="Confirm Password"
                    type="password"
                    value={dangerState.password}
                    onChange={(e) => setDangerState({ password: e.target.value })}
                    placeholder="Enter your password to confirm"
                    required
                  />
                  <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <Button type="submit" variant="danger" loading={dangerLoading}>
                      Yes, Delete Forever
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => { setShowDeleteConfirm(false); setDangerMessage({ type: '', text: '' }); setDangerState({ password: '' }); }}>
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <Button variant="danger" onClick={() => setShowDeleteConfirm(true)}>
                  Delete Account Permanently
                </Button>
              )}
            </div>
          </motion.div>
        )}
          {/* â”€â”€ OVERVIEW TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {activeTab === 'overview' && (
          <motion.div
            key="overview"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}
          >
            {/* KPI Stats Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '1.25rem',
              }}
            >
              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                  Enrolled Courses
                </div>
                <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--text-100)', fontFamily: 'var(--font-mono)' }}>
                  {profileData?.enrolledTracks?.length ?? 0}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-300)', marginTop: '0.25rem' }}>
                  {profileData?.enrolledTracks?.length > 0
                    ? profileData.enrolledTracks.map(t => t.title || t.courseId).join(' â€¢ ')
                    : 'No Active Track Enrollments'}
                </div>
              </div>

              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                  Curriculum Progress
                </div>
                <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                  {courseStats?.progressPercentage || 0}%
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-300)', marginTop: '0.25rem' }}>
                  {courseStats?.completedTotal || 0} of {courseStats?.totalCards || 0} modules finished
                </div>
              </div>

              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                  Hands-on Projects
                </div>
                <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent-primary)', fontFamily: 'var(--font-mono)' }}>
                  {courseStats?.completedProjects || 0} / {courseStats?.projectCards || 0}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-300)', marginTop: '0.25rem' }}>
                  Practical offensive tools built
                </div>
              </div>

              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.5rem' }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-400)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                  Account Security
                </div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: user?.twoFactorEnabled ? 'var(--success)' : 'var(--warning)', marginTop: '0.35rem' }}>
                  {user?.twoFactorEnabled ? 'ðŸ›¡ï¸ Protected (2FA)' : 'âš ï¸ 2FA Unbound'}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-300)', marginTop: '0.25rem' }}>
                  Login count: {user?.loginCount || 1} sessions
                </div>
              </div>
            </div>

            {/* Achievements and digital badges */}
            <section style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', color: 'var(--text-100)', margin: '0 0 0.3rem' }}>Achievements &amp; rewards</h3>
                  <p style={{ color: 'var(--text-400)', fontSize: '0.85rem', margin: 0 }}>Course milestones and credentials earned on MalForge LMS.</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setActiveTab('courses')}>View course progress</Button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
                {[
                  { title: 'Modules completed', value: courseStats?.completedModules || 0, icon: 'ðŸ“˜' },
                  { title: 'Projects completed', value: courseStats?.completedProjects || 0, icon: 'ðŸ§ª' },
                ].map((achievement) => (
                  <div key={achievement.title} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                    <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>{achievement.icon}</span>
                    <div>
                      <div style={{ color: 'var(--text-400)', fontSize: '0.78rem' }}>{achievement.title}</div>
                      <strong style={{ color: 'var(--text-100)', fontSize: '1.15rem' }}>{achievement.value}</strong>
                    </div>
                  </div>
                ))}
                {[
                  { title: 'Windows Offensive Fundamentals Specialist', threshold: 50 },
                  { title: 'Certified Windows Offensive Security Operator (CWOSO)', threshold: 100 },
                ].map((badge) => {
                  const progress = courseStats?.windows?.progressPercentage ?? courseStats?.progressPercentage ?? 0;
                  const isEarned = progress >= badge.threshold;
                  return (
                    <div key={badge.title} style={{ border: `1px solid ${isEarned ? 'var(--accent-cyan)' : 'var(--border)'}`, borderRadius: 'var(--r-md)', padding: '1rem', display: 'flex', alignItems: 'center', gap: '0.85rem', background: isEarned ? 'var(--bg-2)' : 'transparent' }}>
                      <span aria-hidden="true" style={{ fontSize: '1.5rem' }}>{isEarned ? 'ðŸ…' : 'ðŸ”’'}</span>
                      <div>
                        <div style={{ color: 'var(--text-100)', fontSize: '0.85rem', fontWeight: 600 }}>{badge.title}</div>
                        <div style={{ color: isEarned ? 'var(--success)' : 'var(--text-400)', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                          {isEarned ? 'Digital badge earned' : `${progress}% complete Â· ${badge.threshold}% required`}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Split Details Section */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
              {/* Bio & Professional Summary */}
              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.75rem' }}>
                <h3 style={{ fontSize: '1.1rem', color: 'var(--text-100)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>ðŸ“‘</span> Researcher Bio
                </h3>
                <p style={{ color: 'var(--text-200)', lineHeight: '1.7', fontSize: '0.92rem', marginBottom: '1.5rem' }}>
                  {formData.bio || 'No personal bio set. Click "Edit Profile" to share your offensive security journey, research interests, or background.'}
                </p>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '1rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Focus Area</span>
                    <p style={{ fontSize: '0.9rem', color: 'var(--text-100)', fontWeight: 500, margin: '0.2rem 0 0' }}>
                      {formData.preferences?.preferredLanguage} Evasion
                    </p>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Skill Level</span>
                    <p style={{ fontSize: '0.9rem', color: 'var(--text-100)', fontWeight: 500, margin: '0.2rem 0 0' }}>
                      {formData.preferences?.experienceLevel}
                    </p>
                  </div>
                </div>
              </div>

              {/* Contact & Social Overview */}
              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '1.75rem' }}>
                <h3 style={{ fontSize: '1.1rem', color: 'var(--text-100)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>ðŸ“ž</span> Contact &amp; Identifiers
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem', gap: '1rem' }}>
                    <span style={{ color: 'var(--text-400)' }}>Contact email</span>
                    <span style={{ color: 'var(--text-100)', fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' }}>{formData.contact?.email || 'â€”'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-400)' }}>Phone</span>
                    <span style={{ color: 'var(--text-100)' }}>{formData.contact?.phone || 'â€”'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-400)' }}>Location</span>
                    <span style={{ color: 'var(--text-100)' }}>{formData.contact?.location || 'â€”'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-400)' }}>Country</span>
                    <span style={{ color: 'var(--text-100)' }}>{formData.contact?.country || 'â€”'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
                    <span style={{ color: 'var(--text-400)' }}>Organization</span>
                    <span style={{ color: 'var(--text-100)' }}>{formData.contact?.organization || 'MalForge Community'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-400)' }}>GitHub</span>
                    <span style={{ color: 'var(--accent-cyan)' }}>
                      {formData.contact?.github ? `@${formData.contact.github}` : 'â€”'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* â”€â”€ COURSES & PROGRESSION TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {activeTab === 'courses' && (
          <motion.div
            key="courses"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}
          >
            {/* Windows Curriculum Card */}
            <div style={{
              background: 'var(--bg-1)',
              border: `1px solid ${user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? 'rgba(6, 182, 212, 0.3)' : 'var(--border)'}`,
              borderRadius: 'var(--r-lg)',
              padding: '2rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.4rem' }}>ðŸªŸ</span>
                    <h2 style={{ fontSize: '1.35rem', color: 'var(--text-100)', margin: 0 }}>
                      Windows Offensive Security &amp; Malware Engineering
                    </h2>
                    <Badge variant={user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? 'medium' : 'inactive'}>
                      {user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? 'ENROLLED' : 'NOT ENROLLED'}
                    </Badge>
                  </div>
                  <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', maxWidth: '750px' }}>
                    Comprehensive training track covering Windows architecture, native API hooking, process injection,
                    Active Directory security, and defense evasion methods.
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>
                    {user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows')
                      ? `${courseStats?.windows?.progressPercentage ?? (courseStats?.progressPercentage || 0)}%`
                      : 'Locked'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>
                    Completion Rate
                  </div>
                </div>
              </div>

              {/* Progress bar */}
              <div className="progress-bar-bg" style={{ marginBottom: '1.5rem', height: '10px' }}>
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? (courseStats?.windows?.progressPercentage ?? (courseStats?.progressPercentage || 0)) : 0}%`,
                    background: 'linear-gradient(90deg, var(--accent-cyan), #3b82f6)'
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-400)' }}>
                <div>Track Code: <strong style={{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-mono)' }}>WIN-OFFSEC-01</strong></div>
                <div>Modules Completed: <strong style={{ color: 'var(--text-200)' }}>{courseStats?.windows?.completedModules ?? 0} / {courseStats?.windows?.moduleCards ?? 5}</strong></div>
                <div>Projects Finished: <strong style={{ color: 'var(--text-200)' }}>{courseStats?.windows?.completedProjects ?? 0} / {courseStats?.windows?.projectCards ?? 5}</strong></div>
                <div>Status: <strong style={{ color: user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? 'var(--success)' : 'var(--text-500)' }}>
                  {user?.role === 'admin' || (user?.enrolledCourses || []).includes('windows') ? 'Active Enrollment' : 'Not Enrolled'}
                </strong></div>
              </div>
            </div>

            {/* Android Curriculum Card */}
            <div style={{
              background: 'var(--bg-1)',
              border: `1px solid ${user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? 'rgba(16, 185, 129, 0.3)' : 'var(--border)'}`,
              borderRadius: 'var(--r-lg)',
              padding: '2rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '1.4rem' }}>ðŸ¤–</span>
                    <h2 style={{ fontSize: '1.35rem', color: 'var(--text-100)', margin: 0 }}>
                      Android Offensive Security Development
                    </h2>
                    <Badge variant={user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? 'success' : 'inactive'}>
                      {user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? 'ENROLLED' : 'NOT ENROLLED'}
                    </Badge>
                  </div>
                  <p style={{ color: 'var(--text-300)', fontSize: '0.9rem', maxWidth: '750px' }}>
                    Advanced mobile security curriculum covering runtime hooking with Frida, Binder IPC attack surfaces,
                    native ARM64 reverse engineering, Accessibility RATs, and rootkit evasion frameworks.
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '2rem', fontWeight: 700, color: '#10b981', fontFamily: 'var(--font-mono)' }}>
                    {user?.role === 'admin' || (user?.enrolledCourses || []).includes('android')
                      ? `${courseStats?.android?.progressPercentage ?? 0}%`
                      : 'Locked'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>
                    Completion Rate
                  </div>
                </div>
              </div>

              {/* Progress bar */}
              <div className="progress-bar-bg" style={{ marginBottom: '1.5rem', height: '10px' }}>
                <div
                  className="progress-bar-fill"
                  style={{
                    width: `${user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? (courseStats?.android?.progressPercentage ?? 0) : 0}%`,
                    background: 'linear-gradient(90deg, #10b981, #06b6d4)'
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-400)' }}>
                <div>Track Code: <strong style={{ color: '#10b981', fontFamily: 'var(--font-mono)' }}>AND-OFFSEC-01</strong></div>
                <div>Modules Completed: <strong style={{ color: 'var(--text-200)' }}>{courseStats?.android?.completedModules ?? 0} / {courseStats?.android?.moduleCards ?? 6}</strong></div>
                <div>Projects Finished: <strong style={{ color: 'var(--text-200)' }}>{courseStats?.android?.completedProjects ?? 0} / {courseStats?.android?.projectCards ?? 5}</strong></div>
                <div>Status: <strong style={{ color: user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? 'var(--success)' : 'var(--text-500)' }}>
                  {user?.role === 'admin' || (user?.enrolledCourses || []).includes('android') ? 'Active Enrollment' : 'Not Enrolled'}
                </strong></div>
              </div>
            </div>

            {/* Completed Course Cards List */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '1rem' }}>
                Completed Course Material ({courseStats?.completedTotal || 0})
              </h3>

              {courseStats?.completedCards?.length === 0 ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-400)', border: '1px dashed var(--border)', borderRadius: 'var(--r-md)' }}>
                  <p style={{ marginBottom: '0.5rem' }}>No modules or projects marked complete yet.</p>
                  <p style={{ fontSize: '0.85rem' }}>Go to Modules or Projects to mark items complete as you study!</p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                  {courseStats?.completedCards?.map((card) => {
                    const isAndroid = (card.courseId || 'windows') === 'android';
                    return (
                      <div
                        key={card._id}
                        style={{
                          background: 'var(--bg-2)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--r-md)',
                          padding: '1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span
                              style={{
                                fontSize: '0.65rem',
                                padding: '1px 5px',
                                borderRadius: 'var(--r-full)',
                                fontFamily: 'var(--font-mono)',
                                fontWeight: 600,
                                background: isAndroid ? 'rgba(16, 185, 129, 0.12)' : 'rgba(6, 182, 212, 0.12)',
                                color: isAndroid ? '#10b981' : 'var(--accent-cyan)',
                                border: `1px solid ${isAndroid ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`
                              }}
                            >
                              {isAndroid ? 'ðŸ¤– Android' : 'ðŸªŸ Win'}
                            </span>
                            <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-400)' }}>
                              {card.serialNumber}
                            </span>
                          </div>
                          <Badge variant={card.complexity === 'Hard' ? 'hard' : card.complexity === 'Medium' ? 'medium' : 'basics'}>
                            {card.complexity}
                          </Badge>
                        </div>
                        <h4 style={{ fontSize: '0.95rem', color: 'var(--text-100)', margin: '0.25rem 0' }}>
                          {card.title}
                        </h4>
                        <span style={{ fontSize: '0.75rem', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          âœ“ Completed &bull; {card.section?.toUpperCase()}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* â”€â”€ PERSONAL & CONTACT INFO TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {activeTab === 'legacy-personal' && (
          <motion.div
            key="personal"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
          >
            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
                <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '1.5rem' }}>
                  Personal Information
                </h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
                  <Input
                    label="Full Name"
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="e.g. John Doe"
                    required
                  />
                  <Input
                    label="Date of Birth"
                    type="date"
                    value={formData.dateOfBirth}
                    max={new Date().toISOString().slice(0, 10)}
                    onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })}
                  />
                  <Input
                    label="Professional Headline"
                    value={formData.headline}
                    onChange={(e) => setFormData({ ...formData, headline: e.target.value })}
                    placeholder="e.g. Offensive Security Researcher / Red Teamer"
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                  <label className="form-label">Biography</label>
                  <textarea
                    rows={4}
                    className="form-input"
                    value={formData.bio}
                    onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
                    placeholder="Briefly describe your offensive cybersecurity experience, background, or goals..."
                    style={{ resize: 'vertical' }}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem' }}>
                  <div>
                    <label className="form-label">Username (System Handle)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={user?.username || ''}
                      disabled
                      style={{ opacity: 0.6, cursor: 'not-allowed' }}
                    />
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-400)' }}>Assigned permanently upon registration</span>
                  </div>
                  <div>
                    <label className="form-label">Bound Email Address</label>
                    <input
                      type="text"
                      className="form-input"
                      value={user?.email || ''}
                      disabled
                      style={{ opacity: 0.6, cursor: 'not-allowed' }}
                    />
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-400)' }}>Sign-in email is managed separately and cannot be changed here.</span>
                  </div>
                </div>
              </div>

              {/* Contact Information */}
              <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
                <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '1.5rem' }}>
                  Contact &amp; Social Links
                </h3>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                  <Input
                    label="Contact Email"
                    type="email"
                    value={formData.contact.email}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, email: e.target.value } })}
                    placeholder="you@example.com"
                    autoComplete="email"
                  />
                  <Input
                    label="Phone Number"
                    value={formData.contact.phone}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, phone: e.target.value } })}
                    placeholder="+1 (555) 019-2834"
                  />
                  <Input
                    label="Country"
                    value={formData.contact.country}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, country: e.target.value } })}
                    placeholder="e.g. United States"
                    autoComplete="country-name"
                  />
                  <Input
                    label="Location / Region"
                    value={formData.contact.location}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, location: e.target.value } })}
                    placeholder="e.g. Austin, TX or Remote"
                  />
                  <Input
                    label="Organization / Company"
                    value={formData.contact.organization}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, organization: e.target.value } })}
                    placeholder="e.g. Cyber Defense Labs"
                  />
                  <Input
                    label="Personal Website"
                    value={formData.contact.website}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, website: e.target.value } })}
                    placeholder="https://example.com"
                  />
                  <Input
                    label="GitHub Username"
                    value={formData.contact.github}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, github: e.target.value } })}
                    placeholder="username"
                  />
                  <Input
                    label="LinkedIn Profile"
                    value={formData.contact.linkedin}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, linkedin: e.target.value } })}
                    placeholder="linkedin.com/in/username"
                  />
                  <Input
                    label="Discord Handle"
                    value={formData.contact.discord}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, discord: e.target.value } })}
                    placeholder="user#1234 or @handle"
                  />
                  <Input
                    label="Twitter / X"
                    value={formData.contact.twitter}
                    onChange={(e) => setFormData({ ...formData, contact: { ...formData.contact, twitter: e.target.value } })}
                    placeholder="@handle"
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <Button type="submit" variant="primary" loading={saving} style={{ minWidth: '160px' }}>
                  Save Profile Changes
                </Button>
              </div>
            </form>
          </motion.div>
        )}

        {/* â”€â”€ SECURITY & AUTHENTICATION TAB â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
        {activeTab === 'legacy-security' && (
          <motion.div
            key="security"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}
          >
            {/* Account Status Card */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '1.25rem' }}>
                Account Security Status
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
                <div style={{ background: 'var(--bg-2)', padding: '1rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Two-Factor Authentication</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 600, color: user?.twoFactorEnabled ? 'var(--success)' : 'var(--warning)', marginTop: '0.25rem' }}>
                    {user?.twoFactorEnabled ? 'ðŸ”’ TOTP Active (Secured)' : 'âš ï¸ Unconfigured'}
                  </div>
                </div>

                <div style={{ background: 'var(--bg-2)', padding: '1rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Account State</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 600, color: user?.isActive ? 'var(--success)' : 'var(--warning)', marginTop: '0.25rem' }}>
                    {user?.isActive ? 'âœ“ Verified &amp; Active' : 'â—‹ Pending Activation'}
                  </div>
                </div>

                <div style={{ background: 'var(--bg-2)', padding: '1rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Last Active Session</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-100)', marginTop: '0.25rem' }}>
                    {formatDateTime(user?.lastLoginAt)}
                  </div>
                </div>

                <div style={{ background: 'var(--bg-2)', padding: '1rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-400)', textTransform: 'uppercase' }}>Origin IP</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-100)', marginTop: '0.25rem', fontFamily: 'var(--font-mono)' }}>
                    {user?.lastLoginIp || '127.0.0.1'}
                  </div>
                </div>
              </div>
            </div>

            {/* â”€â”€ MFA DEVICE ROTATION CARD â”€â”€ */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.25rem' }}>Rotate Authenticator Device</h3>
                  <p style={{ color: 'var(--text-300)', fontSize: '0.85rem' }}>
                    Changed phone or authenticator app? Bind a new device without losing account access.
                  </p>
                </div>
                {mfaRotateStep !== 'idle' && (
                  <button
                    onClick={resetMfaRotateFlow}
                    style={{ background: 'none', border: 'none', color: 'var(--text-400)', cursor: 'pointer', fontSize: '0.82rem', textDecoration: 'underline', padding: 0 }}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {/* Error Banner */}
              {mfaRotateError && (
                <div style={{ padding: '0.75rem 1rem', borderRadius: 'var(--r-md)', marginBottom: '1.25rem', background: 'var(--accent-primary-dim)', color: 'var(--accent-primary)', border: '1px solid rgba(239,68,68,0.3)', fontSize: '0.88rem' }}>
                  âš ï¸ {mfaRotateError}
                </div>
              )}

              {/* STEP 1 â€” Enter current TOTP code or backup code */}
              {mfaRotateStep === 'idle' && (
                <form onSubmit={handleMfaCycle} style={{ maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {mfaRotateUseBackup ? (
                    <Input
                      label="Emergency Backup Code"
                      type="text"
                      value={mfaRotateBackupCode}
                      onChange={(e) => setMfaRotateBackupCode(e.target.value.replace(/[^a-fA-F0-9]/g, '').slice(0, 10))}
                      placeholder="10-character code"
                      required
                      style={{ textAlign: 'center', letterSpacing: '0.25em', fontSize: '1.1rem', fontFamily: 'var(--font-mono)' }}
                    />
                  ) : (
                    <Input
                      label="Current Authenticator Code"
                      type="text"
                      value={mfaRotateCurrentCode}
                      onChange={(e) => setMfaRotateCurrentCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit TOTP code"
                      required
                      style={{ textAlign: 'center', letterSpacing: '0.5em', fontSize: '1.2rem', fontFamily: 'var(--font-mono)' }}
                    />
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <Button type="submit" variant="primary" loading={mfaRotateLoading} style={{ alignSelf: 'flex-start' }}>
                      Begin Device Rotation
                    </Button>
                    <button
                      type="button"
                      onClick={() => setMfaRotateUseBackup(!mfaRotateUseBackup)}
                      style={{ background: 'none', border: 'none', color: 'var(--text-300)', cursor: 'pointer', fontSize: '0.82rem', textDecoration: 'underline', padding: 0 }}
                    >
                      {mfaRotateUseBackup ? 'Use Authenticator Code' : 'Lost device? Use backup code'}
                    </button>
                  </div>
                </form>
              )}

              {/* STEP 2 â€” Scan new QR, enter new TOTP code */}
              {mfaRotateStep === 'step2' && mfaRotateData && (
                <form onSubmit={handleMfaCycleVerify} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    {/* QR Code */}
                    <div style={{ textAlign: 'center', background: 'var(--bg-0)', padding: '1.25rem', borderRadius: 'var(--r-lg)', border: '1px solid var(--border)', flexShrink: 0 }}>
                      <p style={{ color: 'var(--text-400)', fontSize: '0.8rem', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Scan with Authenticator App</p>
                      <img src={mfaRotateData.qrCodeUrl} alt="New MFA QR Code" style={{ width: 180, height: 180, borderRadius: 'var(--r-sm)', border: '4px solid white', display: 'block', margin: '0 auto' }} />
                    </div>
                    {/* Manual Entry */}
                    <div style={{ flex: 1, minWidth: 240 }}>
                      <p style={{ color: 'var(--text-300)', fontSize: '0.88rem', marginBottom: '0.75rem' }}>
                        Open your authenticator app (Google Authenticator, Authy, etc.), scan the QR code, then enter the 6-digit code it generates below.
                      </p>
                      <div style={{ background: 'var(--bg-0)', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', padding: '0.75rem 1rem', marginBottom: '1rem' }}>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-400)', textTransform: 'uppercase', marginBottom: '0.25rem' }}>Manual Key</div>
                        <code style={{ fontSize: '0.82rem', color: 'var(--text-100)', letterSpacing: '0.1em', wordBreak: 'break-all', fontFamily: 'var(--font-mono)' }}>{mfaRotateData.secret}</code>
                      </div>
                      <Input
                        label="New Authenticator Code"
                        type="text"
                        value={mfaRotateNewCode}
                        onChange={(e) => setMfaRotateNewCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        required
                        autoFocus
                        style={{ textAlign: 'center', letterSpacing: '0.5em', fontSize: '1.2rem', fontFamily: 'var(--font-mono)' }}
                      />
                    </div>
                  </div>
                  <Button type="submit" variant="primary" loading={mfaRotateLoading} style={{ alignSelf: 'flex-start' }}>
                    Confirm New Device
                  </Button>
                </form>
              )}

              {/* STEP 3 â€” Show new backup codes */}
              {mfaRotateStep === 'done' && (
                <div style={{ maxWidth: '600px' }}>
                  <div style={{ padding: '1rem 1.25rem', borderRadius: 'var(--r-md)', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', marginBottom: '1.25rem' }}>
                    <p style={{ color: 'var(--accent-primary)', fontWeight: 700, fontSize: '0.95rem', marginBottom: '0.35rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Save Your New Backup Codes</p>
                    <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', lineHeight: 1.55 }}>
                      Your authenticator device has been successfully rotated. These 10 new single-use backup codes replace your old ones. They will <strong>not be shown again</strong>.
                    </p>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', fontFamily: 'var(--font-mono)', marginBottom: '1.5rem' }}>
                    {mfaRotateBackupCodes.map((code, idx) => (
                      <div key={idx} style={{ background: 'var(--bg-0)', padding: '0.6rem 0.9rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', fontSize: '0.95rem', letterSpacing: '0.15em', color: 'var(--text-100)', textAlign: 'center' }}>
                        {code}
                      </div>
                    ))}
                  </div>
                  <Button variant="secondary" onClick={resetMfaRotateFlow}>
                    Done â€” Close Rotation
                  </Button>
                </div>
              )}

              {/* Backup Codes Regeneration Section */}
              {mfaRotateStep === 'idle' && (
                <div style={{ marginTop: '2rem', paddingTop: '1.5rem', borderTop: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <h4 style={{ fontSize: '1rem', color: 'var(--text-100)', marginBottom: '0.25rem' }}>Regenerate Disaster Recovery Codes</h4>
                      <p style={{ color: 'var(--text-400)', fontSize: '0.82rem' }}>Running low on emergency codes? Issue 10 new codes and revoke existing ones.</p>
                    </div>
                    {!mfaRegenPrompt && mfaRegenCodes.length === 0 && (
                      <Button variant="secondary" onClick={() => setMfaRegenPrompt(true)} style={{ fontSize: '0.82rem' }}>
                        Regenerate Codes
                      </Button>
                    )}
                  </div>

                  {mfaRegenPrompt && (
                    <form onSubmit={handleRegenerateBackupCodes} style={{ maxWidth: '420px', marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      {mfaRegenError && (
                        <div style={{ padding: '0.5rem 0.75rem', borderRadius: 'var(--r-sm)', background: 'var(--accent-primary-dim)', color: 'var(--accent-primary)', fontSize: '0.82rem' }}>
                          âš ï¸ {mfaRegenError}
                        </div>
                      )}
                      <Input
                        label="Enter Current Authenticator Code"
                        type="text"
                        value={mfaRegenCode}
                        onChange={(e) => setMfaRegenCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit code"
                        required
                        style={{ textAlign: 'center', letterSpacing: '0.4em', fontFamily: 'var(--font-mono)' }}
                      />
                      <div style={{ display: 'flex', gap: '0.75rem' }}>
                        <Button type="submit" variant="primary" loading={mfaRegenLoading}>Confirm &amp; Issue Codes</Button>
                        <Button type="button" variant="secondary" onClick={() => { setMfaRegenPrompt(false); setMfaRegenCode(''); setMfaRegenError(''); }}>Cancel</Button>
                      </div>
                    </form>
                  )}

                  {mfaRegenCodes.length > 0 && (
                    <div style={{ marginTop: '1.25rem', padding: '1rem', borderRadius: 'var(--r-md)', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)' }}>
                      <p style={{ color: 'var(--accent-primary)', fontWeight: 700, fontSize: '0.9rem', marginBottom: '0.35rem' }}>New Disaster Recovery Codes</p>
                      <p style={{ color: 'var(--text-300)', fontSize: '0.82rem', marginBottom: '1rem' }}>Save these now â€” they will not be shown again:</p>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontFamily: 'var(--font-mono)', marginBottom: '1rem' }}>
                        {mfaRegenCodes.map((code, idx) => (
                          <div key={idx} style={{ background: 'var(--bg-0)', padding: '0.5rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', textAlign: 'center', color: 'var(--text-100)' }}>
                            {code}
                          </div>
                        ))}
                      </div>
                      <Button variant="secondary" onClick={() => setMfaRegenCodes([])} style={{ fontSize: '0.82rem' }}>Done / Close</Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Change Password Form */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                Change Password
              </h3>
              <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                Changing your password will instantly invalidate all active sessions across other devices.
              </p>

              {passwordMessage.text && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--r-md)',
                    marginBottom: '1.25rem',
                    background: passwordMessage.type === 'error' ? 'var(--accent-primary-dim)' : 'var(--success-dim)',
                    color: passwordMessage.type === 'error' ? 'var(--accent-primary)' : 'var(--success)',
                    border: `1px solid ${passwordMessage.type === 'error' ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
                    fontSize: '0.88rem',
                  }}
                >
                  {passwordMessage.text}
                </div>
              )}

              <form onSubmit={handleChangePassword} style={{ maxWidth: '480px', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <Input
                  label="Current Password"
                  type="password"
                  value={passwordState.currentPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                  required
                />
                <Input
                  label="New Password"
                  type="password"
                  value={passwordState.newPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, newPassword: e.target.value })}
                  placeholder="Min 8 chars, 1 uppercase, 1 number, 1 symbol"
                  required
                />
                <Input
                  label="Confirm New Password"
                  type="password"
                  value={passwordState.confirmPassword}
                  onChange={(e) => setPasswordState({ ...passwordState, confirmPassword: e.target.value })}
                  placeholder="Repeat new password"
                  required
                />

                <Button type="submit" variant="primary" loading={passwordLoading} style={{ alignSelf: 'flex-start' }}>
                  Update Password
                </Button>
              </form>
            </div>

            {/* â”€â”€ PREFERENCES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
            <div style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '2rem' }}>
              <h3 style={{ fontSize: '1.15rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
                Learning &amp; Communication Preferences
              </h3>
              <p style={{ color: 'var(--text-300)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                Tailor your LMS experience and notification settings.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
                <Select
                  label="Preferred Offensive Development Language"
                  value={formData.preferences.preferredLanguage}
                  onChange={(e) => setFormData({
                    ...formData,
                    preferences: { ...formData.preferences, preferredLanguage: e.target.value },
                  })}
                  options={[
                    { value: 'C/C++', label: 'C/C++ (Win32 API & Evasion)' },
                    { value: 'Java/Kotlin', label: 'Java/Kotlin (Android Offensive Dev)' },
                    { value: 'PowerShell', label: 'PowerShell (Living off the Land)' },
                    { value: 'C#', label: 'C# / .NET (Reflective Assembly)' },
                    { value: 'Assembly', label: 'x86/x64 Assembly (Shellcoding)' },
                    { value: 'Python', label: 'Python (Exploit Scripting)' },
                    { value: 'Go', label: 'Go (Cross-platform Malware)' },
                    { value: 'Rust', label: 'Rust (Memory Safe Exploits)' },
                  ]}
                />

                <Select
                  label="Current Skill Assessment"
                  value={formData.preferences.experienceLevel}
                  onChange={(e) => setFormData({
                    ...formData,
                    preferences: { ...formData.preferences, experienceLevel: e.target.value },
                  })}
                  options={[
                    { value: 'Beginner', label: 'Beginner (Starting Windows Security)' },
                    { value: 'Intermediate', label: 'Intermediate (Userland API Exploits)' },
                    { value: 'Advanced', label: 'Advanced (Kernel & Evasion Techniques)' },
                    { value: 'Red Teamer', label: 'Red Teamer (Adversary Simulation Operator)' },
                  ]}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer', color: 'var(--text-200)' }}>
                  <input
                    type="checkbox"
                    checked={formData.preferences.securityAlerts}
                    onChange={(e) => setFormData({
                      ...formData,
                      preferences: { ...formData.preferences, securityAlerts: e.target.checked },
                    })}
                    style={{ width: 18, height: 18, accentColor: 'var(--accent-primary)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 500 }}>Immediate Security Alerts</div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-400)' }}>
                      Notify me of new device logins or authentication state changes.
                    </span>
                  </div>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer', color: 'var(--text-200)' }}>
                  <input
                    type="checkbox"
                    checked={formData.preferences.emailNotifications}
                    onChange={(e) => setFormData({
                      ...formData,
                      preferences: { ...formData.preferences, emailNotifications: e.target.checked },
                    })}
                    style={{ width: 18, height: 18, accentColor: 'var(--accent-primary)' }}
                  />
                  <div>
                    <div style={{ fontWeight: 500 }}>Course &amp; Project Updates</div>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-400)' }}>
                      Receive updates when new offensive security modules or hands-on projects are published.
                    </span>
                  </div>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '2rem' }}>
                <Button type="submit" variant="primary" loading={saving} onClick={handleSaveProfile} style={{ minWidth: '160px' }}>
                  Save Preferences
                </Button>
              </div>
            </div>
          </motion.div>
        )}

      </AnimatePresence>

      {/* â”€â”€ AVATAR MODAL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ */}
      {showAvatarModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          onClick={() => setShowAvatarModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-1)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--r-xl)',
              padding: '2rem',
              maxWidth: 520,
              width: '90%',
              boxShadow: 'var(--shadow-modal)',
            }}
          >
            <h3 style={{ fontSize: '1.25rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>
              Choose Profile Photo
            </h3>
            <p style={{ color: 'var(--text-400)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
              Select a cyber operative avatar or upload your custom profile picture.
            </p>

            {/* Presets Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '1.5rem' }}>
              {AVATAR_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  onClick={() => handleSelectPresetAvatar(preset.url)}
                  style={{
                    background: 'var(--bg-2)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--r-md)',
                    padding: '0.75rem',
                    textAlign: 'center',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--accent-primary)')}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border)')}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    style={{ width: 64, height: 64, margin: '0 auto 0.5rem', borderRadius: '50%' }}
                  />
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-300)' }}>{preset.label}</div>
                </div>
              ))}
            </div>

            {/* Custom URL Input */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label className="form-label">Or Image URL</label>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <input
                  type="url"
                  className="form-input"
                  placeholder="https://example.com/photo.png"
                  value={customAvatarUrl}
                  onChange={(e) => setCustomAvatarUrl(e.target.value)}
                />
                <Button size="sm" variant="secondary" onClick={handleApplyCustomAvatar}>
                  Apply
                </Button>
              </div>
            </div>

            {/* File Upload Option */}
            <div style={{ marginBottom: '1.5rem' }}>
              <label className="form-label">Or upload a JPG, PNG, or WebP image (max 5MB)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileUpload}
                style={{ fontSize: '0.85rem', color: 'var(--text-300)' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setShowAvatarModal(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
