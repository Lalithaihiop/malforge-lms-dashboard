require('dotenv').config();
const http = require('http');

const runTest = async (name, testFn) => {
  try {
    console.log(`\n[RUNNING] ${name}`);
    await testFn();
    console.log(`[PASS] \x1b[32m${name}\x1b[0m`);
  } catch (err) {
    console.log(`[FAIL] \x1b[31m${name}\x1b[0m\n   -> ${err.message}`);
    process.exit(1);
  }
};

const req = (path, method = 'GET', body = null, token = null) => {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: '127.0.0.1',
      port: 5000,
      path: `/api${path}`,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };
    if (token) options.headers['Cookie'] = `token=${token}`;
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const request = http.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch {
          resolve({ status: res.statusCode, data });
        }
      });
    });

    request.on('error', reject);
    if (body) request.write(JSON.stringify(body));
    request.end();
  });
};

(async () => {
  console.log("=== INITIATING ZERO-TOLERANCE SECURITY AUDIT: MAIL-LOCKED INVITES ===");

  let adminToken = '';
  let activeInviteCode = '';

  const jwt = require('jsonwebtoken');
  const mongoose = require('mongoose');
  await mongoose.connect('mongodb://localhost:27017/malforge');
  const User = require('./models/User');
  const admin = await User.findOne({ email: 'admin@malforge.io' });
  const freshAdminToken = jwt.sign({ id: admin._id, v: admin.tokenVersion }, process.env.JWT_SECRET || 'dev_secret_key_change_in_prod', { expiresIn: '1h' });

  const salt = Date.now();
  const testEmail1 = `legit_${salt}@student.com`;
  const testEmail2 = `second_${salt}@student.com`;
  const testUser1 = `legit_user_${salt}`;

  await runTest("1. UNAUTHENTICATED INVITE GENERATION", async () => {
    const res = await req('/auth/invites/generate', 'POST', { email: 'hacker@blackhat.com' });
    if (res.status !== 401 && res.status !== 403 && res.status !== 429) throw new Error(`Allowed unauthenticated generation. Expected 401/429, got ${res.status}`);
  });

  await runTest("2. ADMIN-LED SECURE INVITE GENERATION", async () => {
    const res = await req('/auth/invites/generate', 'POST', { email: testEmail1 }, freshAdminToken);
    if (res.status !== 201) throw new Error(`Admin generation failed: ${res.data.message || res.status}`);
    if (!res.data.code) throw new Error("Cryptographic code not returned!");
    activeInviteCode = res.data.code;
    console.log(`   -> Generated Code: ...${activeInviteCode.substring(0, 10)}...`);
  });

  await runTest("3. PUBLIC INVITATION VERIFICATION / EMAIL EXTRACTION", async () => {
    const res = await req(`/auth/invites/verify/${activeInviteCode}`, 'GET');
    if (res.status !== 200) throw new Error(`Could not verify valid code: ${res.data.message}`);
    if (res.data.email !== testEmail1) throw new Error(`Email mismatch! Expected ${testEmail1}, got ${res.data.email}`);
  });

  await runTest("4. INVALID CODE CONSUMPTION DROPPED", async () => {
    const res = await req('/auth/register-invite', 'POST', {
      code: 'fake_code_123', username: `shadow_${salt}`, password: 'Password@123'
    });
    if (res.status !== 400) throw new Error(`Accepted invalid code! Exp 400, Got ${res.status}`);
  });

  await runTest("5. SUCCESSFUL INVITE CONSUMPTION (REGISTRATION)", async () => {
    const res = await req('/auth/register-invite', 'POST', {
      code: activeInviteCode, username: testUser1, password: 'Password@123'
    });
    if (res.status !== 201) throw new Error(`Consumption failed! ${res.data.message}`);
  });

  await runTest("6. BURNED TICKET REPLAY BLOCK", async () => {
    const res = await req('/auth/register-invite', 'POST', {
      code: activeInviteCode, username: `diff_${salt}`, password: 'Password@123'
    });
    if (res.status !== 400) throw new Error(`ALLOWED A REPLAY ATTACK! Expected 400, got ${res.status}`);
    console.log(`   -> Attack physically blocked: ${res.data.message}`);
  });

  await runTest("7. USERNAME COLLISION PREVENTION", async () => {
    const inviteRes = await req('/auth/invites/generate', 'POST', { email: testEmail2 }, freshAdminToken);
    const newCode = inviteRes.data.code;
    const res = await req('/auth/register-invite', 'POST', {
      code: newCode, username: testUser1, password: 'Password@123' // Same username as Test 5
    });
    if (res.status !== 409) throw new Error(`Username conflict failed to block. Expected 409, got ${res.status}`);
  });

  await mongoose.disconnect();
  console.log("\n=== ALL ZERO-TOLERANCE SECURITY PERIMETERS HOLDING ===");
  process.exit(0);
})();
