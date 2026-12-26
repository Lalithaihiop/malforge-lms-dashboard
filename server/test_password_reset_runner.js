'use strict';
require('dotenv').config();
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('./models/User');

const BASE = 'http://localhost:5000/api/auth';
let PASSED = 0;
let FAILED = 0;

async function req(method, path, body) {
  const res = await fetch(${BASE}, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function assert(condition, testName, details) {
  if (condition) { console.log(  PASS: ); PASSED++; }
  else { console.error(  FAIL: ); FAILED++; }
}

let TEST_EMAIL;

async function setup() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const testUser = await User.findOne({ isActive: true, role: 'user' }).lean();
  if (!testUser) { console.error('No active user found. Seed DB first.'); process.exit(1); }
  TEST_EMAIL = testUser.email;
  console.log('Testing with: ' + testUser.username + ' <' + TEST_EMAIL + '>');
}

(async () => {
  console.log('\n=== MalForge Password Reset -- Security Test Suite ===\n');
  try {
    await setup();

    // T1: Non-existent email -- should still return 200
    console.log('\n-- T1: Enumeration Guard');
    const fake = 'noone_' + Date.now() + '@test.io';
    let r = await req('POST', '/forgot-password', { email: fake });
    assert(r.status === 200, 'Non-existent email -> 200', 'status=' + r.status);
    assert(r.data.message && r.data.message.includes('If that email'), 'Generic message returned', r.data.message);

    // T2: Valid email -- same generic 200
    console.log('\n-- T2: Valid Email Returns Generic 200');
    r = await req('POST', '/forgot-password', { email: TEST_EMAIL });
    assert(r.status === 200, 'Valid email -> 200', 'status=' + r.status);

    // T3: Malformed token (32 chars, not 64)
    console.log('\n-- T3: Malformed Token Rejected');
    r = await req('POST', '/reset-password/' + 'a'.repeat(32), { password: 'NewPass@123' });
    assert(r.status === 400, 'Short token -> 400', 'status=' + r.status);

    // T4: Valid-format but unknown token
    console.log('\n-- T4: Valid Format Unknown Token');
    const unknown = crypto.randomBytes(32).toString('hex');
    r = await req('POST', '/reset-password/' + unknown, { password: 'Str0ng!Pass123' });
    assert(r.status === 400, 'Unknown token -> 400', 'status=' + r.status);

    // T5: Inject a real token -- weak password
    console.log('\n-- T5: Weak Password on Reset');
    let plainToken = crypto.randomBytes(32).toString('hex');
    let hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
    await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: hashedToken, passwordResetExpires: new Date(Date.now() + 3600000) });
    r = await req('POST', '/reset-password/' + plainToken, { password: 'weakpass' });
    assert(r.status === 400, 'Weak password -> 400', 'status=' + r.status + ' msg=' + r.data.message);

    // Re-inject (weak password should NOT have consumed the token since validation fires first)
    await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: hashedToken, passwordResetExpires: new Date(Date.now() + 3600000) });

    // T6: Valid reset -- strong password
    console.log('\n-- T6: Valid Reset');
    r = await req('POST', '/reset-password/' + plainToken, { password: 'Str0ng!NewPass' + Date.now() });
    assert(r.status === 200, 'Valid reset -> 200', 'status=' + r.status + ' msg=' + r.data.message);
    let user = await User.findOne({ email: TEST_EMAIL }).select('+passwordResetToken +passwordResetExpires');
    assert(!user.passwordResetToken, 'Token cleared from DB');
    assert(!user.passwordResetExpires, 'Expiry cleared from DB');
    const usedToken = plainToken;

    // T7: Replay the same token
    console.log('\n-- T7: Token Replay Prevention');
    r = await req('POST', '/reset-password/' + usedToken, { password: 'Str0ng!Replay123' });
    assert(r.status === 400, 'Replayed token -> 400', 'status=' + r.status);

    // T8: Expired token
    console.log('\n-- T8: Expired Token');
    plainToken = crypto.randomBytes(32).toString('hex');
    hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
    await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: hashedToken, passwordResetExpires: new Date(Date.now() - 1000) });
    r = await req('POST', '/reset-password/' + plainToken, { password: 'Str0ng!Expired123' });
    assert(r.status === 400, 'Expired token -> 400', 'status=' + r.status);
    await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: null, passwordResetExpires: null });

    // T9: Session invalidation
    console.log('\n-- T9: Session Invalidation');
    user = await User.findOne({ email: TEST_EMAIL }).select('+tokenVersion');
    const prevVersion = user.tokenVersion;
    plainToken = crypto.randomBytes(32).toString('hex');
    hashedToken = crypto.createHash('sha256').update(plainToken).digest('hex');
    await User.findOneAndUpdate({ email: TEST_EMAIL }, { passwordResetToken: hashedToken, passwordResetExpires: new Date(Date.now() + 3600000) });
    await req('POST', '/reset-password/' + plainToken, { password: 'Fin@lSession!Test' + Date.now() });
    user = await User.findOne({ email: TEST_EMAIL }).select('+tokenVersion');
    assert(user.tokenVersion > prevVersion, 'tokenVersion incremented (' + prevVersion + ' -> ' + user.tokenVersion + ')');

  } catch (err) {
    console.error('RUNNER ERROR:', err.message);
    FAILED++;
  } finally {
    await mongoose.connection.close();
    console.log('\n=== Results: ' + PASSED + ' passed, ' + FAILED + ' failed ===\n');
    process.exit(FAILED > 0 ? 1 : 0);
  }
})();
