'use strict';
/**
 * MalForge LMS — Password Reset Flow
 * Functional + Security Test Suite  (STEP 11)
 *
 * Run:  node test_password_reset.js
 * Prereq: Server running on localhost:5000 with seeded DB.
 *
 * Tests:
 *  T1  — Enumeration guard (unknown email → identical generic 200)
 *  T2  — Valid email → generic 200 (no distinction from T1)
 *  T3  — Token format validation (32-char hex → 400)
 *  T4  — Valid-format but unknown token → 400
 *  T5  — Weak password on valid token → 400 (token NOT consumed)
 *  T6  — Valid reset (strong password) → 200, token cleared from DB
 *  T7  — Replay same token → 400 (single-use enforcement)
 *  T8  — Expired token → 400
 *  T9  — Session invalidation (tokenVersion incremented after reset)
 *  T10 — Inactive account → generic 200, no reset email (silent)
 *  T11 — SQL/NoSQL injection in email field → sanitised / 200 or 400, no crash
 *  T12 — Regression: /api/auth/login still works with existing credentials
 */

require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const mongoose = require('mongoose');

const BASE = 'http://localhost:5000/api/auth';
let PASSED = 0;
let FAILED = 0;
const RESULTS = [];

// ── Helpers ────────────────────────────────────────────────────────────────────

async function req(method, urlPath, body) {
  const res = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function assert(condition, testName, details = '') {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    PASSED++;
    RESULTS.push({ test: testName, result: 'PASS' });
  } else {
    console.error(`  ❌ FAIL: ${testName}${details ? ' — ' + details : ''}`);
    FAILED++;
    RESULTS.push({ test: testName, result: 'FAIL', details });
  }
}

function injectToken(plain) {
  return crypto.createHash('sha256').update(plain).digest('hex');
}

async function setResetToken(User, email, { expiresIn = 3600000 } = {}) {
  const plain = crypto.randomBytes(32).toString('hex');
  const hashed = injectToken(plain);
  await User.findOneAndUpdate(
    { email },
    {
      passwordResetToken: hashed,
      passwordResetExpires: new Date(Date.now() + expiresIn),
    }
  );
  return { plain, hashed };
}

// ── Setup ──────────────────────────────────────────────────────────────────────

let TEST_EMAIL;
let ADMIN_EMAIL;

async function setup() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });

  const users = await User.find({}).select('email role isActive').lean();
  console.log(`  Found ${users.length} users in DB:`);
  users.forEach(u => console.log(`    • ${u.email} [${u.role}] active=${u.isActive}`));

  const activeUser = users.find(u => u.role === 'user' && u.isActive);
  const adminUser = users.find(u => u.role === 'admin' && u.isActive);

  if (!activeUser) { console.error('❌ No active user found. Run: npm run seed'); process.exit(1); }
  if (!adminUser) { console.error('❌ No admin user found. Run: npm run seed'); process.exit(1); }

  TEST_EMAIL = activeUser.email;
  ADMIN_EMAIL = adminUser.email;

  await mongoose.connection.close();
  console.log(`  TEST_EMAIL:  ${TEST_EMAIL}`);
  console.log(`  ADMIN_EMAIL: ${ADMIN_EMAIL}\n`);
}

// ── Main ───────────────────────────────────────────────────────────────────────

(async () => {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║   MalForge LMS — Password Reset: Functional & Security Tests ║');
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  // Verify server reachable
  try {
    const health = await fetch('http://localhost:5000/api/health');
    if (!health.ok) throw new Error(`Status ${health.status}`);
    const hData = await health.json();
    console.log(`  🟢 Server reachable — MongoDB: ${hData.mongo}, env: ${hData.environment}\n`);
  } catch (e) {
    console.error(`  ❌ Server not reachable at http://localhost:5000 — ${e.message}`);
    console.error('     Start the server first:  npm run dev');
    process.exit(1);
  }

  await setup();

  // Re-connect for direct DB manipulation in security tests
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });

  // ──────────────────────────────────────────────────────────────────────────────
  // T1 — Enumeration Guard: unknown email must return same 200 as valid email
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('── T1: Enumeration Guard (unknown email) ──');
  const fakeEmail = `ghost_${Date.now()}@nowhere-test.io`;
  let r = await req('POST', '/forgot-password', { email: fakeEmail });
  assert(r.status === 200, 'T1a — unknown email returns HTTP 200', `got ${r.status}`);
  assert(
    r.data.message && r.data.message.startsWith('If that email'),
    'T1b — response is the generic message',
    r.data.message
  );

  // ──────────────────────────────────────────────────────────────────────────────
  // T2 — Valid email returns IDENTICAL generic 200
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T2: Valid Email → Generic 200 ──');
  r = await req('POST', '/forgot-password', { email: TEST_EMAIL });
  assert(r.status === 200, 'T2a — valid email returns HTTP 200', `got ${r.status}`);
  assert(
    r.data.message && r.data.message.startsWith('If that email'),
    'T2b — same generic message (no distinction from T1)',
    r.data.message
  );

  // ──────────────────────────────────────────────────────────────────────────────
  // T3 — Malformed token (32 hex chars, not 64) → 400 validation error
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T3: Malformed Token Rejected ──');
  r = await req('POST', `/reset-password/${'a'.repeat(32)}`, { password: 'NewPass@123A' });
  assert(r.status === 400, 'T3 — 32-char token → HTTP 400', `got ${r.status}`);

  // ──────────────────────────────────────────────────────────────────────────────
  // T4 — Valid-format (64-char hex) but unknown token → 400
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T4: Valid-Format Unknown Token ──');
  const unknownToken = crypto.randomBytes(32).toString('hex');
  r = await req('POST', `/reset-password/${unknownToken}`, { password: 'Str0ng!Pass123A' });
  assert(r.status === 400, 'T4 — unknown 64-char token → HTTP 400', `got ${r.status}`);

  // ──────────────────────────────────────────────────────────────────────────────
  // T5 — Weak password on valid token → 400, token NOT consumed
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T5: Weak Password on Valid Token ──');
  let { plain: weakPlain } = await setResetToken(User, TEST_EMAIL);
  r = await req('POST', `/reset-password/${weakPlain}`, { password: 'weakpassword' });
  assert(r.status === 400, 'T5a — weak password → HTTP 400', `got ${r.status} msg=${r.data.message}`);
  // Token must still exist (validation fires before any DB write)
  const userAfterWeakAttempt = await User.findOne({ email: TEST_EMAIL })
    .select('+passwordResetToken +passwordResetExpires');
  assert(
    !!userAfterWeakAttempt.passwordResetToken,
    'T5b — token NOT consumed by failed validation',
    `token present: ${!!userAfterWeakAttempt.passwordResetToken}`
  );

  // ──────────────────────────────────────────────────────────────────────────────
  // T6 — Valid reset with strong password → 200, token cleared from DB
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T6: Valid Reset (Strong Password) ──');
  // Re-inject fresh token (the old one is still valid from T5)
  const { plain: validPlain } = await setResetToken(User, TEST_EMAIL);
  const newPass = `Str0ng!Reset_${Date.now()}`;
  r = await req('POST', `/reset-password/${validPlain}`, { password: newPass });
  assert(r.status === 200, 'T6a — valid reset → HTTP 200', `got ${r.status} msg=${r.data.message}`);
  assert(
    r.data.message && r.data.message.toLowerCase().includes('successful'),
    'T6b — success message returned',
    r.data.message
  );
  const userAfterReset = await User.findOne({ email: TEST_EMAIL })
    .select('+passwordResetToken +passwordResetExpires');
  assert(!userAfterReset.passwordResetToken, 'T6c — passwordResetToken cleared from DB');
  assert(!userAfterReset.passwordResetExpires, 'T6d — passwordResetExpires cleared from DB');
  const usedToken = validPlain; // keep for T7

  // ──────────────────────────────────────────────────────────────────────────────
  // T7 — Replay the same token → 400 (single-use)
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T7: Token Replay Prevention ──');
  r = await req('POST', `/reset-password/${usedToken}`, { password: `Replay!Str0ng_${Date.now()}` });
  assert(r.status === 400, 'T7 — replayed token → HTTP 400', `got ${r.status}`);

  // ──────────────────────────────────────────────────────────────────────────────
  // T8 — Expired token → 400
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T8: Expired Token ──');
  const { plain: expiredPlain } = await setResetToken(User, TEST_EMAIL, { expiresIn: -1000 });
  r = await req('POST', `/reset-password/${expiredPlain}`, { password: `Expired!Str0ng_${Date.now()}` });
  assert(r.status === 400, 'T8 — expired token → HTTP 400', `got ${r.status}`);
  // Clean up
  await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: null, passwordResetExpires: null });

  // ──────────────────────────────────────────────────────────────────────────────
  // T9 — Session invalidation: tokenVersion must increment after successful reset
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T9: Session Invalidation (tokenVersion++) ──');
  const userBefore = await User.findOne({ email: TEST_EMAIL }).select('+tokenVersion');
  const prevVersion = userBefore.tokenVersion;
  const { plain: sessionPlain } = await setResetToken(User, TEST_EMAIL);
  await req('POST', `/reset-password/${sessionPlain}`, { password: `Session!Str0ng_${Date.now()}` });
  const userAfterSession = await User.findOne({ email: TEST_EMAIL }).select('+tokenVersion');
  assert(
    userAfterSession.tokenVersion > prevVersion,
    `T9 — tokenVersion incremented (${prevVersion} → ${userAfterSession.tokenVersion})`,
    `prev=${prevVersion} now=${userAfterSession.tokenVersion}`
  );

  // ──────────────────────────────────────────────────────────────────────────────
  // T10 — Inactive account: silent 200, no reset email
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T10: Inactive Account (silent 200) ──');
  // Create a temp inactive user directly in DB
  const tempEmail = `inactive_${Date.now()}@test.internal`;
  const hash = await bcrypt.hash('TempPass@123A', 12);
  const tempUser = new User({
    username: `inactive_test_${Date.now()}`,
    email: tempEmail,
    password: hash,
    role: 'user',
    isActive: false,
  });
  await tempUser.save({ validateBeforeSave: false });
  r = await req('POST', '/forgot-password', { email: tempEmail });
  assert(r.status === 200, 'T10a — inactive account → HTTP 200', `got ${r.status}`);
  assert(
    r.data.message && r.data.message.startsWith('If that email'),
    'T10b — same generic message (no account disclosure)',
    r.data.message
  );
  // Token must NOT have been set for inactive user
  const inactiveUser = await User.findOne({ email: tempEmail }).select('+passwordResetToken');
  assert(!inactiveUser.passwordResetToken, 'T10c — no reset token stored for inactive account');
  // Cleanup
  await User.deleteOne({ email: tempEmail });

  // ─────────────────────────────────────────────────────────────────────────────
  // T11 — NoSQL injection in email field (must not crash server or enumerate)
  // ─────────────────────────────────────────────────────────────────────────────
  console.log('\n── T11: NoSQL Injection in Email Field ──');
  const injections = [
    { email: { '$gt': '' } },          // Mongo operator injection
    { email: "' OR '1'='1" },          // SQL-style injection
    { email: '../../etc/passwd' },     // Path traversal attempt
  ];
  let allInjectionsSafe = true;
  for (const payload of injections) {
    try {
      r = await req('POST', '/forgot-password', payload);
      // Must be 400 (validation) or 200 (generic), never 500
      if (r.status === 500) {
        console.error(`    ❌ Injection caused 500: ${JSON.stringify(payload)}`);
        allInjectionsSafe = false;
      }
    } catch (e) {
      console.error(`    ❌ Injection caused exception: ${e.message}`);
      allInjectionsSafe = false;
    }
  }
  assert(allInjectionsSafe, 'T11 — NoSQL/SQL injections handled safely (no 500, no crash)');

  // ──────────────────────────────────────────────────────────────────────────────
  // T12 — Regression: existing login endpoint still works
  // ──────────────────────────────────────────────────────────────────────────────
  console.log('\n── T12: Regression — Login Endpoint Still Functional ──');
  // We changed the student password in T6/T9 via direct DB, so test admin login
  // with known seed credentials. This confirms the login path is unaffected.
  r = await req('POST', '/login', { email: ADMIN_EMAIL, password: 'Admin@123A' });
  // 200 = success, 403 = mfa required — both are valid "login working" states
  // 401 would mean credentials rejected (regression)
  const loginWorking = r.status === 200 || r.status === 403 || r.status === 302;
  assert(
    loginWorking && r.status !== 500,
    `T12 — /api/auth/login endpoint functional (status ${r.status})`,
    `got ${r.status} — ${JSON.stringify(r.data).slice(0, 120)}`
  );

  // ──────────────────────────────────────────────────────────────────────────────
  // Summary
  // ──────────────────────────────────────────────────────────────────────────────
  await mongoose.connection.close();

  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log(`║  RESULTS: ${PASSED} passed  |  ${FAILED} failed  |  ${PASSED + FAILED} total`);
  console.log('╚══════════════════════════════════════════════════════════════╝\n');

  if (FAILED > 0) {
    console.log('Failed tests:');
    RESULTS.filter(r => r.result === 'FAIL').forEach(r => {
      console.log(`  ❌ ${r.test}${r.details ? ' — ' + r.details : ''}`);
    });
  }

  process.exit(FAILED > 0 ? 1 : 0);
})();
