const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const BASE_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('═══════════════════════════════════════════════════════════');
  console.log('🧪 VERIFICATION SUITE — PHASE 3 (MED-01, MED-03, MED-04, MED-05)');
  console.log('═══════════════════════════════════════════════════════════\n');

  let passed = 0;
  let failed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✅ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${message}`);
      failed++;
    }
  }

  // Connect to MongoDB for direct verification
  const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/malforge';
  await mongoose.connect(MONGO_URI);

  const User = require('./models/User');
  const Profile = require('./models/Profile');
  const InviteCode = require('./models/InviteCode');
  const errorHandler = require('./middleware/errorHandler');
  const AppError = require('./utils/AppError');

  // ─────────────────────────────────────────────────────────
  // TEST 1: MED-01 — Strong JWT Secret
  // ─────────────────────────────────────────────────────────
  console.log('1. Testing MED-01: JWT_SECRET Cryptographic Strength...');
  const secret = process.env.JWT_SECRET || '';
  assert(secret.length >= 64, `JWT_SECRET length is ${secret.length} (>= 64 chars required)`);
  assert(!secret.includes('change_in_production'), 'JWT_SECRET does not contain "change_in_production" placeholder');
  assert(!secret.includes('dev_secret'), 'JWT_SECRET does not contain "dev_secret" placeholder');

  // Verify JWT signing and verifying with this secret
  const testPayload = { id: 'testuser123', role: 'admin' };
  const token = jwt.sign(testPayload, secret, { expiresIn: '5m' });
  const decoded = jwt.verify(token, secret);
  assert(decoded.id === 'testuser123', 'JWT sign/verify roundtrip works cleanly with strong secret');

  // ─────────────────────────────────────────────────────────
  // TEST 2: MED-03 — errorHandler Stack / Mongo Internals Protection
  // ─────────────────────────────────────────────────────────
  console.log('\n2. Testing MED-03: errorHandler Development Leakage Prevention...');

  // Mock req, res to test errorHandler response output in development
  const mockReq = { id: 'req-test-123' };
  let devResponse = null;
  let devStatusCode = null;

  const mockRes = {
    status(code) {
      devStatusCode = code;
      return {
        json(data) {
          devResponse = data;
          return data;
        },
      };
    },
  };

  // Test 2a: Duplicate field error normalization
  const duplicateErr = {
    name: 'MongoServerError',
    code: 11000,
    keyValue: { email: 'duplicate@test.com' },
    message: 'E11000 duplicate key error collection: malforge.users index: email_1 dup key: { email: "duplicate@test.com" }',
    stack: 'Error: MongoServerError\n    at Connection.sendCommand ...',
  };

  errorHandler(duplicateErr, mockReq, mockRes, () => { });
  assert(devStatusCode === 400, 'Duplicate key error returned HTTP 400 status');
  assert(devResponse && devResponse.message === 'Email already exists. Please use another value!', `Duplicate key error message sanitized: "${devResponse?.message}"`);
  assert(devResponse && devResponse.stack === undefined, 'Stack trace is NOT exposed in client response');
  assert(devResponse && devResponse.error === undefined, 'Raw database error object is NOT exposed in client response');

  // Test 2b: Standard application error in development
  const genericErr = new AppError('Sample operational error', 403);
  genericErr.code = 'COURSE_ACCESS_DENIED';
  errorHandler(genericErr, mockReq, mockRes, () => { });
  assert(devStatusCode === 403, 'Operational error returned status 403');
  assert(devResponse && devResponse.message === 'Sample operational error', 'Operational message passed cleanly');
  assert(devResponse && devResponse.code === 'COURSE_ACCESS_DENIED', 'Operational code included');
  assert(devResponse && devResponse.stack === undefined, 'Stack trace is NOT exposed for operational errors');

  // ─────────────────────────────────────────────────────────
  // TEST 3: MED-04 — InviteCode Compound Index
  // ─────────────────────────────────────────────────────────
  console.log('\n3. Testing MED-04: InviteCode Compound Index...');
  const schemaIndexes = InviteCode.schema.indexes();
  const hasCompoundIndex = schemaIndexes.some(([fields]) => {
    return fields.code === 1 && fields.used === 1 && fields.expiresAt === 1;
  });
  assert(hasCompoundIndex, 'InviteCode schema defines compound index on { code: 1, used: 1, expiresAt: 1 }');

  // Ensure indexes are synced in MongoDB
  await InviteCode.createIndexes();
  const dbIndexes = await InviteCode.collection.getIndexes();
  const hasDbIndex = Boolean(dbIndexes['code_1_used_1_expiresAt_1']);
  assert(hasDbIndex, 'MongoDB database has active compound index on { code: 1, used: 1, expiresAt: 1 }');

  // ─────────────────────────────────────────────────────────
  // TEST 4: MED-05 — customFields Input Sanitization
  // ─────────────────────────────────────────────────────────
  console.log('\n4. Testing MED-05: customFields Input Sanitization & Security...');

  // Get admin and student users for API tests
  const student = await User.findOne({ email: 'student@malforge.io' });
  const studentToken = jwt.sign({ id: student._id, v: student.tokenVersion }, secret, { expiresIn: '1h' });

  // 4a. Prototype pollution attempt with raw JSON __proto__
  const protoRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: '{"customFields":{"__proto__":{"polluted":true}}}',
  });
  assert(protoRes.status === 400, `Prototype pollution key (__proto__) rejected with HTTP 400 (got ${protoRes.status})`);

  // 4b. Forbidden keys: constructor, prototype, invalid characters (@, space), and length > 40
  const constructorRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'constructor': 'malicious',
      },
    }),
  });
  assert(constructorRes.status === 400, `Forbidden property (constructor) rejected with HTTP 400 (got ${constructorRes.status})`);

  const invalidCharRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'invalid@character!': 'bad',
      },
    }),
  });
  assert(invalidCharRes.status === 400, `Special characters in key rejected with HTTP 400 (got ${invalidCharRes.status})`);

  const tooLongKeyRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        ['key_' + 'a'.repeat(45)]: 'bad',
      },
    }),
  });
  assert(tooLongKeyRes.status === 400, `Key exceeding 40 characters rejected with HTTP 400 (got ${tooLongKeyRes.status})`);

  // 4c. Non-primitive value (nested object or array)
  const nestedRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'validKey': { nested: 'object' },
      },
    }),
  });
  assert(nestedRes.status === 400, `Nested object value rejected with HTTP 400 (got ${nestedRes.status})`);

  const arrayRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'validKey': [1, 2, 3],
      },
    }),
  });
  assert(arrayRes.status === 400, `Array value rejected with HTTP 400 (got ${arrayRes.status})`);

  // 4d. Unbounded payload (> 20 keys)
  const tooMany = {};
  for (let i = 0; i < 25; i++) {
    tooMany[`field_${i}`] = `value_${i}`;
  }
  const maxRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: tooMany,
    }),
  });
  assert(maxRes.status === 400, `Exceeding 20 custom fields rejected with HTTP 400 (got ${maxRes.status})`);

  // 4e. Legitimate primitives (string, number, boolean)
  const validRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'matrix_handle': 'Neo_01',
        'level_score': 95,
        'badge_opt_in': true,
      },
    }),
  });
  const validJson = await validRes.json();
  assert(validRes.status === 200, `Valid custom fields accepted with HTTP 200 (got ${validRes.status})`);
  assert(validJson.profile && validJson.profile.customFields, 'Profile returned updated customFields');
  assert(validJson.profile.customFields['matrix_handle'] === 'Neo_01', 'customFields.matrix_handle correctly stored');
  assert(validJson.profile.customFields['level_score'] === 95, 'customFields.level_score correctly stored');
  assert(validJson.profile.customFields['badge_opt_in'] === true, 'customFields.badge_opt_in correctly stored');

  // 4f. Delete field via null
  const deleteRes = await fetch(`${BASE_URL}/profile/me`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentToken}`,
    },
    body: JSON.stringify({
      customFields: {
        'matrix_handle': null,
      },
    }),
  });
  const deleteJson = await deleteRes.json();
  assert(deleteRes.status === 200, 'Deleting custom field with null succeeded with HTTP 200');
  assert(deleteJson.profile.customFields['matrix_handle'] === undefined, 'customFields.matrix_handle was deleted');
  assert(deleteJson.profile.customFields['level_score'] === 95, 'Other custom fields preserved');

  // 4g. Schema-level validator in Profile model
  const testProfile = new Profile({
    user: new mongoose.Types.ObjectId(),
    fullName: 'Schema Test',
    customFields: new Map([
      ['invalid$key', 'value'],
    ]),
  });
  let schemaValidationError = null;
  try {
    await testProfile.validate();
  } catch (err) {
    schemaValidationError = err;
  }
  assert(schemaValidationError !== null, 'Profile Mongoose model schema validator rejected illegal key directly');

  console.log('\n========================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);
  console.log('========================================');

  await mongoose.disconnect();
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch(err => {
  console.error('Test suite runner crashed:', err);
  process.exit(1);
});
