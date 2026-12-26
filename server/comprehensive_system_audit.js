/**
 * MalForge LMS — Comprehensive System Architecture & Security Audit
 * Validates zero-crash resilience, strict RBAC, multi-course gating,
 * dynamic track granting/revocation, repository isolation, and error handling.
 */

const { authenticator } = require('otplib');

const BASE_URL = 'http://localhost:5000/api';
const TOTP_SECRET = 'HX3224WNJ6GA5E6H';

let adminToken = '';
let winStudentToken = '';
let andStudentToken = '';
let dualStudentToken = '';

let winStudentId = '';
let andStudentId = '';
let dualStudentId = '';

let testCardWinId = '';
let testCardAndId = '';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`  ❌ FAIL: ${message}`);
    failed++;
    throw new Error(message);
  }
  console.log(`  ✅ PASS: ${message}`);
  passed++;
}

async function req(url, options = {}, token = '') {
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (token) {
    headers['Cookie'] = `token=${token}`;
  }
  const res = await fetch(`${BASE_URL}${url}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  // Extract set-cookie token if present
  let setToken = '';
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    const match = setCookie.match(/token=([^;]+)/);
    if (match) setToken = match[1];
  }

  return { status: res.status, data, setToken };
}

async function loginUser(email, password) {
  const step1 = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  if (step1.status !== 200 || !step1.data?.tempToken) {
    throw new Error(`Login Step 1 failed for ${email}: ${JSON.stringify(step1.data)}`);
  }

  const code = authenticator.generate(TOTP_SECRET);
  const step2 = await req('/auth/mfa/verify', {
    method: 'POST',
    headers: { Authorization: `Bearer ${step1.data.tempToken}` },
    body: JSON.stringify({
      code,
    }),
  });

  if (step2.status !== 200 || !step2.setToken) {
    throw new Error(`Login Step 2 MFA failed for ${email}: ${JSON.stringify(step2.data)}`);
  }

  return {
    token: step2.setToken,
    user: step2.data.user,
  };
}

async function runAudit() {
  console.log('\n================================================================');
  console.log('🛡️  MALFORGE LMS SENIOR ARCHITECTURE & ROBUSTNESS AUDIT');
  console.log('================================================================\n');

  try {
    // -------------------------------------------------------------
    // SECTION 1: AUTHENTICATION & MULTI-COURSE SESSION HYDRATION
    // -------------------------------------------------------------
    console.log('[SECTION 1] Authenticating all test actors & verifying course resolution...');

    const adminAuth = await loginUser('admin@malforge.io', 'Admin@123A');
    adminToken = adminAuth.token;
    assert(adminAuth.user.role === 'admin', 'Admin authenticated with admin role');
    assert(
      adminAuth.user.enrolledCourses.includes('windows') && adminAuth.user.enrolledCourses.includes('android'),
      'Admin is implicitly enrolled in all courses (windows + android)'
    );

    const winAuth = await loginUser('student@malforge.io', 'Student@123A');
    winStudentToken = winAuth.token;
    winStudentId = winAuth.user.id;
    assert(
      winAuth.user.enrolledCourses.includes('windows') && !winAuth.user.enrolledCourses.includes('android'),
      'Windows student is only enrolled in windows'
    );

    const andAuth = await loginUser('android_student@malforge.io', 'Android@123A');
    andStudentToken = andAuth.token;
    andStudentId = andAuth.user.id;
    assert(
      andAuth.user.enrolledCourses.includes('android') && !andAuth.user.enrolledCourses.includes('windows'),
      'Android student is only enrolled in android'
    );

    const dualAuth = await loginUser('dual_student@malforge.io', 'Dual@123A');
    dualStudentToken = dualAuth.token;
    dualStudentId = dualAuth.user.id;
    assert(
      dualAuth.user.enrolledCourses.includes('windows') && dualAuth.user.enrolledCourses.includes('android'),
      'Dual student is enrolled in both windows and android'
    );

    // -------------------------------------------------------------
    // SECTION 2: CURRICULUM ACCESS PERIMETERS & QUERIES
    // -------------------------------------------------------------
    console.log('\n[SECTION 2] Verifying course curriculum gating & admin querying...');

    // Admin queries all cards
    const adminAllCards = await req('/cards?courseId=all', { method: 'GET' }, adminToken);
    assert(adminAllCards.status === 200, 'Admin can query /cards?courseId=all (status 200)');
    assert(Array.isArray(adminAllCards.data) && adminAllCards.data.length >= 21, 'Admin receives all 21 catalog cards');

    // Identify one Windows card and one Android card
    const winCards = adminAllCards.data.filter((c) => c.courseId === 'windows');
    const andCards = adminAllCards.data.filter((c) => c.courseId === 'android');
    assert(winCards.length >= 10, `At least 10 Windows cards present (found: ${winCards.length})`);
    assert(andCards.length >= 11, `At least 11 Android cards present (found: ${andCards.length})`);

    testCardWinId = winCards[0]._id;
    testCardAndId = andCards[0]._id;

    // Windows student accessing Windows cards
    const winStudentWinAccess = await req('/cards?courseId=windows', { method: 'GET' }, winStudentToken);
    assert(winStudentWinAccess.status === 200, 'Windows student CAN access Windows cards');

    // Windows student accessing Android cards
    const winStudentAndAccess = await req('/cards?courseId=android', { method: 'GET' }, winStudentToken);
    assert(winStudentAndAccess.status === 403, 'Windows student strictly BLOCKED from Android cards (403)');
    assert(winStudentAndAccess.data.code === 'COURSE_ACCESS_DENIED', 'Returned code COURSE_ACCESS_DENIED');

    // Android student accessing Android cards
    const andStudentAndAccess = await req('/cards?courseId=android', { method: 'GET' }, andStudentToken);
    assert(andStudentAndAccess.status === 200, 'Android student CAN access Android cards');

    // Android student accessing Windows cards
    const andStudentWinAccess = await req('/cards?courseId=windows', { method: 'GET' }, andStudentToken);
    assert(andStudentWinAccess.status === 403, 'Android student strictly BLOCKED from Windows cards (403)');
    assert(andStudentWinAccess.data.code === 'COURSE_ACCESS_DENIED', 'Returned code COURSE_ACCESS_DENIED');

    // Dual student accessing both
    const dualWinAccess = await req('/cards?courseId=windows', { method: 'GET' }, dualStudentToken);
    const dualAndAccess = await req('/cards?courseId=android', { method: 'GET' }, dualStudentToken);
    assert(dualWinAccess.status === 200 && dualAndAccess.status === 200, 'Dual student CAN access both curricula');

    // -------------------------------------------------------------
    // SECTION 3: PROGRESS TRACKING INDEPENDENCE & ISOLATION
    // -------------------------------------------------------------
    console.log('\n[SECTION 3] Verifying progress tracking independence between curricula...');

    // Windows student attempting to toggle Android card progress
    const winStudentToggleAnd = await req(`/cards/${testCardAndId}/progress`, { method: 'POST' }, winStudentToken);
    assert(winStudentToggleAnd.status === 403, 'Windows student cannot modify Android card progress (403)');

    // Android student attempting to toggle Windows card progress
    const andStudentToggleWin = await req(`/cards/${testCardWinId}/progress`, { method: 'POST' }, andStudentToken);
    assert(andStudentToggleWin.status === 403, 'Android student cannot modify Windows card progress (403)');

    // Dual student toggles Android card
    const dualToggleAnd = await req(`/cards/${testCardAndId}/progress`, { method: 'POST' }, dualStudentToken);
    assert(dualToggleAnd.status === 200, 'Dual student toggles Android progress');

    // Verify dual student profile stats separation
    const dualProfile = await req('/profile/me', { method: 'GET' }, dualStudentToken);
    assert(dualProfile.status === 200, 'Dual student profile fetched');
    const courseStats = dualProfile.data.courseStats;
    assert(courseStats.android.completedTotal >= 1, 'Android course reflects completed card');
    assert(courseStats.windows.completedTotal === 0, 'Windows course remains 0% completed (complete isolation)');

    // -------------------------------------------------------------
    // SECTION 4: REPOSITORY ACCESS CONTROL & LISTING ISOLATION
    // -------------------------------------------------------------
    console.log('\n[SECTION 4] Verifying repository access controls & listing isolation...');

    // Windows student listing repos -> must never leak Android repos
    const winStudentRepos = await req('/repos', { method: 'GET' }, winStudentToken);
    assert(winStudentRepos.status === 200, 'Windows student can list repositories');
    const winHasAndroidRepo = winStudentRepos.data.some((r) => r.card?.courseId === 'android');
    assert(!winHasAndroidRepo, 'Windows student receives ZERO Android repositories');

    // Android student listing repos -> must never leak Windows repos
    const andStudentRepos = await req('/repos', { method: 'GET' }, andStudentToken);
    assert(andStudentRepos.status === 200, 'Android student can list repositories');
    const andHasWinRepo = andStudentRepos.data.some((r) => (r.card?.courseId || 'windows') === 'windows');
    assert(!andHasWinRepo, 'Android student receives ZERO Windows repositories');

    // Admin listing repos -> receives all
    const adminRepos = await req('/repos', { method: 'GET' }, adminToken);
    assert(adminRepos.status === 200, 'Admin can list all repositories');

    // -------------------------------------------------------------
    // SECTION 5: INVITE SYSTEM FOR WINDOWS, ANDROID, AND BOTH
    // -------------------------------------------------------------
    console.log('\n[SECTION 5] Verifying course-specific invite generation and self-registration...');

    // Generate Android invite
    const andInviteRes = await req(
      '/auth/invites/generate',
      {
        method: 'POST',
        body: JSON.stringify({ email: `audit_android_${Date.now()}@test.com`, courseId: 'android' }),
      },
      adminToken
    );
    assert(andInviteRes.status === 201, 'Admin generated Android-specific invite');
    assert(andInviteRes.data.courseId === 'android', 'Invite record contains courseId: android');

    const andRegUsername = `and_reg_${Date.now().toString().slice(-6)}`;
    const andRegRes = await req('/auth/register-invite', {
      method: 'POST',
      body: JSON.stringify({
        code: andInviteRes.data.code,
        username: andRegUsername,
        password: 'Password@123',
      }),
    });
    assert(andRegRes.status === 201, 'Successfully registered via Android invite');

    // Fetch user via admin user list to inspect enrolledCourses
    const usersAfterAnd = await req('/auth/users', { method: 'GET' }, adminToken);
    const registeredAndUser = usersAfterAnd.data.users.find((u) => u.username === andRegUsername);
    assert(registeredAndUser !== undefined, 'Android user appears in admin user registry');
    assert(registeredAndUser.enrolledCourses.length === 1, 'New user has exactly 1 enrolled course');
    assert(registeredAndUser.enrolledCourses[0] === 'android', 'New user is enrolled in android');

    // Generate Both invite
    const bothInviteRes = await req(
      '/auth/invites/generate',
      {
        method: 'POST',
        body: JSON.stringify({ email: `audit_both_${Date.now()}@test.com`, courseId: 'both' }),
      },
      adminToken
    );
    assert(bothInviteRes.status === 201, 'Admin generated Dual-course invite');

    // Register user with this Both invite
    const bothRegUsername = `both_reg_${Date.now().toString().slice(-6)}`;
    const bothRegRes = await req('/auth/register-invite', {
      method: 'POST',
      body: JSON.stringify({
        code: bothInviteRes.data.code,
        username: bothRegUsername,
        password: 'Password@123',
      }),
    });
    assert(bothRegRes.status === 201, 'Successfully registered via Dual invite');

    const usersAfterBoth = await req('/auth/users', { method: 'GET' }, adminToken);
    const registeredBothUser = usersAfterBoth.data.users.find((u) => u.username === bothRegUsername);
    assert(registeredBothUser !== undefined, 'Dual user appears in admin user registry');
    assert(
      registeredBothUser.enrolledCourses.includes('windows') && registeredBothUser.enrolledCourses.includes('android'),
      'New user has both windows and android enrolled'
    );

    // -------------------------------------------------------------
    // SECTION 6: DYNAMIC TRACK GRANT & REVOKE
    // -------------------------------------------------------------
    console.log('\n[SECTION 6] Verifying admin dynamic track grant & revoke lifecycle...');

    // Admin grants Android track to the Windows student
    const grantRes = await req(
      `/profile/user/${winStudentId}/courses`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          enrolledTracks: [
            {
              trackId: 'WIN-OFFSEC-01',
              courseId: 'windows',
              title: 'Windows Offensive Security',
              status: 'Active',
            },
            {
              trackId: 'AND-OFFSEC-01',
              courseId: 'android',
              title: 'Android Offensive Security Development',
              status: 'Active',
            },
          ],
        }),
      },
      adminToken
    );
    assert(grantRes.status === 200, 'Admin granted Android track to Windows student');

    // Windows student now attempts to access Android cards -> must be ALLOWED
    const winNowAndAccess = await req('/cards?courseId=android', { method: 'GET' }, winStudentToken);
    assert(winNowAndAccess.status === 200, 'Student can immediately access Android cards after admin grant');

    // Admin revokes Android track from student
    const revokeRes = await req(
      `/profile/user/${winStudentId}/courses`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          enrolledTracks: [
            {
              trackId: 'WIN-OFFSEC-01',
              courseId: 'windows',
              title: 'Windows Offensive Security',
              status: 'Active',
            },
          ],
        }),
      },
      adminToken
    );
    assert(revokeRes.status === 200, 'Admin revoked Android track from student');

    // Windows student attempts to access Android cards -> must be BLOCKED
    const winAfterRevoke = await req('/cards?courseId=android', { method: 'GET' }, winStudentToken);
    assert(winAfterRevoke.status === 403, 'Student immediately receives 403 on Android cards after revocation');

    // -------------------------------------------------------------
    // SECTION 7: RESILIENCE & ERROR HANDLING (ZERO CRASHES)
    // -------------------------------------------------------------
    console.log('\n[SECTION 7] Verifying edge cases, malformed requests, and error resilience...');

    // Malformed Mongo ID on card fetch
    const malformedCard = await req('/cards/not-a-mongo-id', { method: 'GET' }, adminToken);
    assert(malformedCard.status === 400, 'Malformed card ID handled gracefully with 400 (not 500)');

    // Nonexistent valid Mongo ID on card fetch
    const nonexistentCard = await req('/cards/507f1f77bcf86cd799439011', { method: 'GET' }, adminToken);
    assert(nonexistentCard.status === 404, 'Nonexistent card ID handled gracefully with 404 (not 500)');

    // Course catalog endpoint tests
    const allCourses = await req('/courses', { method: 'GET' }, winStudentToken);
    assert(allCourses.status === 200 && Array.isArray(allCourses.data) && allCourses.data.length === 2, 'Courses catalog returns 2 courses');

    const singleCourse = await req('/courses/android', { method: 'GET' }, winStudentToken);
    assert(singleCourse.status === 200 && singleCourse.data.courseId === 'android', 'Single course endpoint returns android course');

    const nonexistentCourse = await req('/courses/linux', { method: 'GET' }, winStudentToken);
    assert(nonexistentCourse.status === 404, 'Nonexistent course returns 404');

    // Admin overview endpoint
    const overview = await req('/admin/overview', { method: 'GET' }, adminToken);
    assert(overview.status === 200, 'Admin overview loads successfully');
    assert(overview.data.users.distribution.windowsOnly !== undefined, 'User distribution metric windowsOnly exists');
    assert(overview.data.users.distribution.androidOnly !== undefined, 'User distribution metric androidOnly exists');
    assert(overview.data.users.distribution.bothCourses !== undefined, 'User distribution metric bothCourses exists');

    console.log('\n================================================================');
    console.log(`🎉 AUDIT COMPLETE: ${passed} PASSED, ${failed} FAILED`);
    console.log('================================================================\n');

    process.exit(failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('\n💥 FATAL AUDIT EXCEPTION:', err);
    process.exit(1);
  }
}

runAudit();
