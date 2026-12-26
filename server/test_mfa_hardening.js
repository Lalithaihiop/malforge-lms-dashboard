'use strict';
// Use the test profile so IP rate limiters do not mask the concurrency behaviour under test.
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
require('dotenv').config();

const http = require('http');
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const cookieParser = require('cookie-parser');
const { authenticator } = require('otplib');

authenticator.options = { window: 1, algorithm: 'sha1' };

const User = require('./models/User');
const Profile = require('./models/Profile');
const AuditLog = require('./models/AuditLog');
const authRoutes = require('./routes/auth');
const globalErrorHandler = require('./middleware/errorHandler');
const { encryptMfaSecret, decryptMfaSecret } = require('./utils/mfaCrypto');

let passed = 0;
let failed = 0;
function assert(cond, msg, details = '') {
  if (cond) { console.log(`  ✅ PASS: ${msg}`); passed++; }
  else { console.error(`  ❌ FAIL: ${msg}${details ? ' — ' + details : ''}`); failed++; }
}
function section(title) {
  console.log('\n' + '─'.repeat(77));
  console.log(`📌 ${title}`);
  console.log('─'.repeat(77));
}

// ── Ephemeral HTTP server ────────────────────────────────────
let server; let baseUrl;
function startServer() {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  app.use(globalErrorHandler);
  return new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
}

async function api(path, { method = 'GET', body, token, cookie } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  const sc = res.headers.get('set-cookie');
  const m = sc && sc.match(/token=([^;]+)/);
  return { status: res.status, data, cookie: m ? `token=${m[1]}` : null, headers: res.headers };
}

// ── Fixtures ─────────────────────────────────────────────────
const runId = crypto.randomBytes(4).toString('hex');
const PASSWORD = 'HardenPassw0rd!#';
const created = [];

async function makeUser(label, { role = 'user', enrolled = true, secret = authenticator.generateSecret() } = {}) {
  const plainCodes = Array.from({ length: 10 }, () => crypto.randomBytes(5).toString('hex'));
  const hashes = enrolled ? await Promise.all(plainCodes.map((c) => bcrypt.hash(c, 4))) : [];
  const user = await User.create({
    username: `h_${label}_${runId}`.slice(0, 30),
    email: `h-${label}-${runId}@malforge.io`,
    password: PASSWORD,
    role,
    isActive: true,
    activatedAt: new Date(),
    twoFactorEnabled: enrolled,
    twoFactorSecret: enrolled ? encryptMfaSecret(secret) : null,
    backupCodes: hashes,
  });
  created.push(user._id);
  return { user, secret, plainCodes, email: user.email };
}

async function loginTemp(u) {
  const r = await api('/api/auth/login', { method: 'POST', body: { email: u.email, password: PASSWORD } });
  return r;
}
// Full session through TOTP
async function fullSession(u) {
  const login = await loginTemp(u);
  await User.updateOne({ _id: u.user._id }, { $set: { lastMfaToken: null } });
  const v = await api('/api/auth/mfa/verify', { method: 'POST', token: login.data.tempToken, body: { code: authenticator.generate(u.secret) } });
  return v;
}
function wrongCodes(secret, n) {
  const out = new Set();
  while (out.size < n) {
    const c = String(Math.floor(Math.random() * 1000000)).padStart(6, '0');
    if (!authenticator.check(c, secret)) out.add(c);
  }
  return [...out];
}

(async () => {
  console.log('\n' + '═'.repeat(79));
  console.log('🛡️  MALFORGE LMS — MFA HARDENING & CONCURRENCY TEST SUITE');
  console.log('═'.repeat(79));

  await mongoose.connect(process.env.MONGO_URI);
  await startServer();

  try {
    // ═══ 1. BRUTE-FORCE LOCKOUT UNDER CONCURRENCY ═══
    section('PHASE 1: Brute-force lockout cannot be bypassed with parallel guesses');
    const u1 = await makeUser('lock');
    const l1 = await loginTemp(u1);
    assert(l1.status === 200 && l1.data.mfaRequired === true, 'Login returns mfaRequired');
    const guesses = wrongCodes(u1.secret, 30);
    const burst = await Promise.all(guesses.map((code) =>
      api('/api/auth/mfa/verify', { method: 'POST', token: l1.data.tempToken, body: { code } })));
    const processed = burst.filter((r) => r.status === 401).length;
    const blocked = burst.filter((r) => r.status === 429).length;
    assert(processed <= 5, `At most 5 of 30 parallel guesses were evaluated (evaluated=${processed}, blocked=${blocked})`);
    assert(blocked >= 25, 'Remaining parallel guesses are rejected with 429');
    const lockedDb = await User.findById(u1.user._id).select('+mfaLockoutUntil');
    assert(lockedDb.mfaLockoutUntil && lockedDb.mfaLockoutUntil > new Date(), 'Account lockout is active after burst');
    const validWhileLocked = await api('/api/auth/mfa/verify', { method: 'POST', token: l1.data.tempToken, body: { code: authenticator.generate(u1.secret) } });
    assert(validWhileLocked.status === 429, 'Even a VALID code is refused during lockout');

    // Backup-code guesses share the same lockout budget
    const u1b = await makeUser('lockbk');
    const l1b = await loginTemp(u1b);
    const bkBurst = await Promise.all(Array.from({ length: 20 }, () =>
      api('/api/auth/mfa/recover', { method: 'POST', token: l1b.data.tempToken, body: { code: crypto.randomBytes(5).toString('hex') } })));
    assert(bkBurst.filter((r) => r.status === 401).length <= 5, 'At most 5 of 20 parallel backup-code guesses were evaluated');

    // ═══ 2. TOTP REPLAY RACE ═══
    section('PHASE 2: A TOTP code is single-use even under parallel submission');
    const u2 = await makeUser('replay');
    const l2 = await loginTemp(u2);
    const code2 = authenticator.generate(u2.secret);
    const twins = await Promise.all(Array.from({ length: 5 }, () =>
      api('/api/auth/mfa/verify', { method: 'POST', token: l2.data.tempToken, body: { code: code2 } })));
    assert(twins.filter((r) => r.status === 200).length === 1, 'Exactly 1 of 5 parallel submissions of the same code succeeds',
      JSON.stringify(twins.map((r) => r.status)));

    // ═══ 3. BACKUP CODE DOUBLE-SPEND ═══
    section('PHASE 3: A backup code is single-use even under parallel submission');
    const u3 = await makeUser('bkrace');
    const l3 = await loginTemp(u3);
    const spend = await Promise.all(Array.from({ length: 5 }, () =>
      api('/api/auth/mfa/recover', { method: 'POST', token: l3.data.tempToken, body: { code: u3.plainCodes[0] } })));
    assert(spend.filter((r) => r.status === 200).length === 1, 'Exactly 1 of 5 parallel redemptions succeeds',
      JSON.stringify(spend.map((r) => r.status)));
    const afterSpend = await User.findById(u3.user._id).select('+backupCodes');
    assert(afterSpend.backupCodes.length === 9, 'Exactly one backup code was consumed (9 remain)', `have ${afterSpend.backupCodes.length}`);

    // ═══ 4. LOST DEVICE: ROTATE WITH BACKUP CODE ═══
    section('PHASE 4: Lost-device recovery — rotate authenticator using a backup code');
    const u4 = await makeUser('lost');
    const l4 = await loginTemp(u4);
    const rec4 = await api('/api/auth/mfa/recover', { method: 'POST', token: l4.data.tempToken, body: { code: u4.plainCodes[0] } });
    assert(rec4.status === 200 && !!rec4.cookie, 'Recover login with backup code succeeds');
    const none = await api('/api/auth/mfa/cycle', { method: 'POST', cookie: rec4.cookie, body: {} });
    assert(none.status === 400, 'Cycle without any proof of possession is rejected (400)');
    const badBk = await api('/api/auth/mfa/cycle', { method: 'POST', cookie: rec4.cookie, body: { backupCode: 'aaaaaaaaaa' } });
    assert(badBk.status === 401, 'Cycle with a wrong backup code is rejected (401)');
    const cyc4 = await api('/api/auth/mfa/cycle', { method: 'POST', cookie: rec4.cookie, body: { backupCode: u4.plainCodes[1] } });
    assert(cyc4.status === 200 && !!cyc4.data.secret && !!cyc4.data.qrCodeUrl, 'Cycle with a valid backup code returns new secret + QR', JSON.stringify(cyc4.data).slice(0, 120));
    const reuse = await api('/api/auth/mfa/cycle', { method: 'POST', cookie: rec4.cookie, body: { backupCode: u4.plainCodes[1] } });
    assert(reuse.status === 401, 'The backup code used for rotation is consumed');
    const ver4 = await api('/api/auth/mfa/cycle-verify', { method: 'POST', cookie: rec4.cookie, body: { code: authenticator.generate(cyc4.data.secret) } });
    assert(ver4.status === 200 && ver4.data.backupCodes?.length === 10, 'New device confirmed and 10 fresh backup codes issued');
    const l4b = await loginTemp(u4);
    const oldCode = await api('/api/auth/mfa/recover', { method: 'POST', token: l4b.data.tempToken, body: { code: u4.plainCodes[2] } });
    assert(oldCode.status === 401, 'Pre-rotation backup codes no longer work');
    await User.updateOne({ _id: u4.user._id }, { $set: { lastMfaToken: null } });
    const newDev = await api('/api/auth/mfa/verify', { method: 'POST', token: l4b.data.tempToken, body: { code: authenticator.generate(cyc4.data.secret) } });
    assert(newDev.status === 200, 'Login works with the NEW authenticator');
    const oldDev = await loginTemp(u4);
    await User.updateOne({ _id: u4.user._id }, { $set: { lastMfaToken: null } });
    const oldTotp = await api('/api/auth/mfa/verify', { method: 'POST', token: oldDev.data.tempToken, body: { code: authenticator.generate(u4.secret) } });
    assert(oldTotp.status === 401, 'The OLD authenticator no longer works');

    // ═══ 5. BACKUP CODE REGENERATION ═══
    section('PHASE 5: Backup code regeneration (self-service, TOTP-gated)');
    const u5 = await makeUser('regen');
    const s5 = await fullSession(u5);
    assert(s5.status === 200, 'Full session established via TOTP');
    const noProof = await api('/api/auth/mfa/backup-codes/regenerate', { method: 'POST', cookie: s5.cookie, body: {} });
    assert(noProof.status === 400, 'Regeneration without a code is rejected (400)');
    const badProof = await api('/api/auth/mfa/backup-codes/regenerate', { method: 'POST', cookie: s5.cookie, body: { currentCode: wrongCodes(u5.secret, 1)[0] } });
    assert(badProof.status === 401, 'Regeneration with a wrong code is rejected (401)');
    const replayProof = await api('/api/auth/mfa/backup-codes/regenerate', { method: 'POST', cookie: s5.cookie, body: { currentCode: authenticator.generate(u5.secret) } });
    assert(replayProof.status === 401, 'Regeneration refuses the code that was just used to log in (replay)');
    await User.updateOne({ _id: u5.user._id }, { $set: { lastMfaToken: null } });
    const regen = await api('/api/auth/mfa/backup-codes/regenerate', { method: 'POST', cookie: s5.cookie, body: { currentCode: authenticator.generate(u5.secret) } });
    assert(regen.status === 200 && regen.data.backupCodes?.length === 10, 'Regeneration with a fresh valid code issues 10 codes');
    assert(/no-store/i.test(regen.headers.get('cache-control') || ''), 'Regeneration response is Cache-Control: no-store');
    const stillValid = await api('/api/auth/me', { cookie: regen.cookie || s5.cookie });
    assert(stillValid.status === 200, 'Calling session survives regeneration (new cookie issued if version bumped)');
    const l5 = await loginTemp(u5);
    const oldBk = await api('/api/auth/mfa/recover', { method: 'POST', token: l5.data.tempToken, body: { code: u5.plainCodes[0] } });
    assert(oldBk.status === 401, 'Old backup codes are invalidated by regeneration');
    const newBk = await api('/api/auth/mfa/recover', { method: 'POST', token: l5.data.tempToken, body: { code: regen.data.backupCodes[0] } });
    assert(newBk.status === 200, 'New backup code works');
    const tempOnly = await api('/api/auth/mfa/backup-codes/regenerate', { method: 'POST', token: l5.data.tempToken, body: { currentCode: '123456' } });
    assert(tempOnly.status === 401, 'A temporary MFA token cannot regenerate backup codes');

    // ═══ 6. HTTP CACHE HEADERS ═══
    section('PHASE 6: Secrets are never cacheable');
    const u6 = await makeUser('cache', { enrolled: false });
    const l6 = await loginTemp(u6);
    const setup6 = await api('/api/auth/mfa/setup', { method: 'POST', token: l6.data.tempToken });
    assert(setup6.status === 200, 'mfa/setup succeeds for unenrolled user');
    assert(/no-store/i.test(setup6.headers.get('cache-control') || ''), '/mfa/setup responds Cache-Control: no-store');
    const bad6 = await api('/api/auth/mfa/verify', { method: 'POST', token: l6.data.tempToken, body: { code: '000000' } });
    assert(/no-store/i.test(bad6.headers.get('cache-control') || ''), '/mfa/verify (even errors) responds Cache-Control: no-store');

    // ═══ 7. LOGIN TRACKING & AUDIT ═══
    section('PHASE 7: A password alone is not a "login" (audit + counters at MFA completion)');
    const u7 = await makeUser('audit');
    const before = await User.findById(u7.user._id);
    const l7 = await loginTemp(u7);
    const mid = await User.findById(u7.user._id);
    const midAudit = await AuditLog.countDocuments({ action: 'LOGIN_SUCCESS', target: u7.email });
    assert(mid.loginCount === before.loginCount, 'Password step does not increment loginCount');
    assert(midAudit === 0, 'Password step does not record LOGIN_SUCCESS');
    const v7 = await api('/api/auth/mfa/verify', { method: 'POST', token: l7.data.tempToken, body: { code: authenticator.generate(u7.secret) } });
    assert(v7.status === 200, 'MFA step succeeds');
    const after = await User.findById(u7.user._id);
    const afterAudit = await AuditLog.countDocuments({ action: 'LOGIN_SUCCESS', target: u7.email });
    assert(after.loginCount === before.loginCount + 1, 'loginCount incremented exactly once at MFA completion');
    assert(!!after.lastLoginAt, 'lastLoginAt recorded at MFA completion');
    assert(afterAudit === 1, 'LOGIN_SUCCESS audited exactly once at MFA completion');

    // ═══ 8. ADMIN SAFEGUARDS ═══
    section('PHASE 8: Admin MFA reset safeguards');
    const adm = await makeUser('admin', { role: 'admin' });
    const admSession = await fullSession(adm);
    const selfReset = await api(`/api/auth/users/${adm.user._id}/reset-mfa`, { method: 'PATCH', cookie: admSession.cookie });
    assert(selfReset.status === 400, 'Admin cannot strip their own MFA via the admin endpoint (400)');
    const admDb = await User.findById(adm.user._id);
    assert(admDb.twoFactorEnabled === true, 'Admin MFA remains enabled');

    // ═══ 9. ENROLLMENT STATE EDGE CASES ═══
    section('PHASE 9: Inconsistent enrollment state cannot dead-end an account');
    const u9 = await makeUser('edge', { enrolled: false });
    await User.updateOne({ _id: u9.user._id }, { $set: { twoFactorEnabled: true, twoFactorSecret: null } });
    const l9 = await loginTemp(u9);
    assert(l9.data.mfaSetupRequired === true, 'Enabled-but-no-secret is treated as NOT enrolled at login');
    const s9 = await api('/api/auth/mfa/setup', { method: 'POST', token: l9.data.tempToken });
    assert(s9.status === 200, 'Setup is allowed for that state (no permanent lockout)', `status ${s9.status}`);
    const v9 = await api('/api/auth/mfa/verify', { method: 'POST', token: l9.data.tempToken, body: { code: authenticator.generate(s9.data.secret) } });
    assert(v9.status === 200 && v9.data.backupCodes?.length === 10, 'Enrollment completes and issues backup codes');

    // ═══ 10. TEMP TOKEN FORGERY ═══
    section('PHASE 10: Temporary token integrity');
    const u10 = await makeUser('forge');
    const forgedWrongKey = jwt.sign({ id: u10.user._id, v: 0, purpose: 'mfa_pending' }, 'attacker-key', { expiresIn: '5m' });
    const f1 = await api('/api/auth/mfa/verify', { method: 'POST', token: forgedWrongKey, body: { code: authenticator.generate(u10.secret) } });
    assert(f1.status === 401, 'Temp token signed with a foreign key is rejected');
    const noneTok = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ id: String(u10.user._id), v: 0, purpose: 'mfa_pending' })).toString('base64url')}.`;
    const f2 = await api('/api/auth/mfa/verify', { method: 'POST', token: noneTok, body: { code: authenticator.generate(u10.secret) } });
    assert(f2.status === 401, 'alg=none token is rejected');
    const fullTok = jwt.sign({ id: u10.user._id, v: 0 }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const f3 = await api('/api/auth/mfa/verify', { method: 'POST', token: fullTok, body: { code: authenticator.generate(u10.secret) } });
    assert(f3.status === 401, 'A full-session token (no mfa_pending purpose) cannot drive step-2 endpoints');

    // ═══ 11. SECRET-AT-REST CRYPTO ═══
    section('PHASE 11: Envelope encryption integrity & key migration');
    const priorKey = process.env.MFA_SECRET_KEY;
    delete process.env.MFA_SECRET_KEY;
    const env1 = encryptMfaSecret('JBSWY3DPEHPK3PXP');
    const [, ivHex, tagHex, cipherHex] = env1.split(':');
    const flip = (hex) => hex.slice(0, -1) + (hex.slice(-1) === '0' ? '1' : '0');
    let threw = false; try { decryptMfaSecret(`enc:${ivHex}:${tagHex}:${flip(cipherHex)}`); } catch { threw = true; }
    assert(threw, 'Tampered ciphertext is rejected');
    threw = false; try { decryptMfaSecret(`enc:${ivHex}:${tagHex.slice(0, 8)}:${cipherHex}`); } catch { threw = true; }
    assert(threw, 'Truncated auth tag is rejected (no short-tag forgery)');
    threw = false; try { decryptMfaSecret(`enc:${ivHex.slice(0, 8)}:${tagHex}:${cipherHex}`); } catch { threw = true; }
    assert(threw, 'Wrong-length IV is rejected');
    process.env.MFA_SECRET_KEY = 'dedicated-mfa-key-' + crypto.randomBytes(16).toString('hex');
    let migrated = null; try { migrated = decryptMfaSecret(env1); } catch { /* handled below */ }
    assert(migrated === 'JBSWY3DPEHPK3PXP', 'Secrets sealed with the JWT-derived key still decrypt after a dedicated MFA_SECRET_KEY is introduced');
    const env2 = encryptMfaSecret('JBSWY3DPEHPK3PXP');
    assert(decryptMfaSecret(env2) === 'JBSWY3DPEHPK3PXP', 'New secrets round-trip under the dedicated key');
    if (priorKey === undefined) delete process.env.MFA_SECRET_KEY; else process.env.MFA_SECRET_KEY = priorKey;
  } catch (err) {
    console.error('💥 UNHANDLED TEST EXCEPTION:', err);
    failed++;
  } finally {
    await User.deleteMany({ _id: { $in: created } });
    await Profile.deleteMany({ user: { $in: created } });
    await AuditLog.deleteMany({ target: new RegExp(`-${runId}@`) });
    await new Promise((r) => server.close(r));
    await mongoose.disconnect();
    console.log('\n' + '═'.repeat(79));
    console.log(`📊 MFA HARDENING RESULTS: ${passed} PASSED | ${failed} FAILED`);
    console.log('═'.repeat(79) + '\n');
    process.exit(failed ? 1 : 0);
  }
})();
