/**
 * Automated Verification Suite for Multi-Course Access Control
 * Tests Scenario 1 (Windows only), Scenario 2 (Android only), Scenario 3 (Both), and Admin.
 */
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

const BASE_URL = 'http://localhost:5000/api';
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_key_change_in_prod';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/malforge';

// Import models
import User from './models/User.js';
import Card from './models/Card.js';

async function getUserTokenAndMe(email) {
  const user = await User.findOne({ email });
  if (!user) throw new Error(`User not found: ${email}`);
  const token = jwt.sign({ id: user._id, v: user.tokenVersion }, JWT_SECRET, { expiresIn: '1h' });

  const res = await fetch(`${BASE_URL}/auth/me`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    }
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Failed to get /auth/me for ${email}: ${JSON.stringify(data)}`);
  return {
    token,
    user: data.user,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    }
  };
}

async function runTests() {
  console.log('🧪 Starting Course Access Control Verification...\n');
  await mongoose.connect(MONGO_URI);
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

  try {
    // 1. Authenticate test users
    console.log('1. Authenticating test users...');
    const winUser = await getUserTokenAndMe('student@malforge.io');
    const androidUser = await getUserTokenAndMe('android_student@malforge.io');
    const dualUser = await getUserTokenAndMe('dual_student@malforge.io');
    const admin = await getUserTokenAndMe('admin@malforge.io');

    assert(winUser.user.enrolledCourses.includes('windows') && !winUser.user.enrolledCourses.includes('android'),
      'Windows user has only windows in enrolledCourses');
    assert(androidUser.user.enrolledCourses.includes('android') && !androidUser.user.enrolledCourses.includes('windows'),
      'Android user has only android in enrolledCourses');
    assert(dualUser.user.enrolledCourses.includes('windows') && dualUser.user.enrolledCourses.includes('android'),
      'Dual user has both windows and android in enrolledCourses');

    // 2. Fetch cards by admin to get card IDs
    console.log('\n2. Fetching course cards...');
    const winCardsRes = await fetch(`${BASE_URL}/cards?courseId=windows`, { headers: admin.headers });
    const winCards = await winCardsRes.json();
    const androidCardsRes = await fetch(`${BASE_URL}/cards?courseId=android`, { headers: admin.headers });
    const androidCards = await androidCardsRes.json();

    const winCard = winCards[0];
    const androidCard = androidCards[0];
    assert(winCards.length > 0 && winCard.courseId === 'windows', 'Windows cards fetched');
    assert(androidCards.length > 0 && androidCard.courseId === 'android', 'Android cards fetched');

    // 3. Test Scenario 1 (Windows User)
    console.log('\n3. Testing Scenario 1 (Windows Only Student)...');
    const winAccessWin = await fetch(`${BASE_URL}/cards?courseId=windows`, { headers: winUser.headers });
    const winCardsData = await winAccessWin.json();
    assert(winAccessWin.status === 200 && winCardsData.length > 0, 'Windows user CAN access Windows cards');

    const winAccessAndroid = await fetch(`${BASE_URL}/cards?courseId=android`, { headers: winUser.headers });
    assert(winAccessAndroid.status === 403, 'Windows user gets 403 on Android cards API');

    const winToggleAndroid = await fetch(`${BASE_URL}/cards/${androidCard._id}/progress`, {
      method: 'POST',
      headers: winUser.headers
    });
    assert(winToggleAndroid.status === 403, 'Windows user gets 403 when toggling Android card progress');

    // 4. Test Scenario 2 (Android User)
    console.log('\n4. Testing Scenario 2 (Android Only Student)...');
    const andAccessAndroid = await fetch(`${BASE_URL}/cards?courseId=android`, { headers: androidUser.headers });
    const andCardsData = await andAccessAndroid.json();
    assert(andAccessAndroid.status === 200 && andCardsData.length > 0, 'Android user CAN access Android cards');

    const andAccessWin = await fetch(`${BASE_URL}/cards?courseId=windows`, { headers: androidUser.headers });
    assert(andAccessWin.status === 403, 'Android user gets 403 on Windows cards API');

    const andToggleWin = await fetch(`${BASE_URL}/cards/${winCard._id}/progress`, {
      method: 'POST',
      headers: androidUser.headers
    });
    assert(andToggleWin.status === 403, 'Android user gets 403 when toggling Windows card progress');

    // 5. Test Scenario 3 (Dual User)
    console.log('\n5. Testing Scenario 3 (Dual Student)...');
    const dualAccessWin = await fetch(`${BASE_URL}/cards?courseId=windows`, { headers: dualUser.headers });
    const dualAccessAnd = await fetch(`${BASE_URL}/cards?courseId=android`, { headers: dualUser.headers });
    assert(dualAccessWin.status === 200 && dualAccessAnd.status === 200, 'Dual user CAN access BOTH Windows and Android cards');

    // Test independent progress: verify toggling Windows card has ZERO effect on Android progress
    const beforeProfileRes = await fetch(`${BASE_URL}/profile/me`, { headers: dualUser.headers });
    const beforeProfile = await beforeProfileRes.json();
    const baselineAndroidCompleted = beforeProfile.courseStats?.android?.completedTotal || 0;

    let toggleWinRes = await fetch(`${BASE_URL}/cards/${winCard._id}/progress`, { method: 'POST', headers: dualUser.headers });
    let toggleWinData = await toggleWinRes.json();
    if (!toggleWinData.completed) {
      toggleWinRes = await fetch(`${BASE_URL}/cards/${winCard._id}/progress`, { method: 'POST', headers: dualUser.headers });
      toggleWinData = await toggleWinRes.json();
    }
    console.log('    Toggle win card result:', toggleWinRes.status, toggleWinData);

    const profileRes = await fetch(`${BASE_URL}/profile/me`, { headers: dualUser.headers });
    const profileData = await profileRes.json();
    console.log('    Profile stats windows:', profileData.courseStats?.windows);
    console.log('    Profile stats android:', profileData.courseStats?.android);

    assert(profileData.courseStats && profileData.courseStats.windows && profileData.courseStats.android,
      'Profile endpoint provides separate courseStats for windows and android');
    assert(profileData.courseStats.windows.completedTotal >= 1,
      'Dual user Windows progress correctly tracked (>= 1)');
    assert(profileData.courseStats.android.completedTotal === baselineAndroidCompleted,
      'Dual user Android progress completely independent (unchanged)');

    // 6. Test Admin overview & courses list
    console.log('\n6. Testing Admin and Course Catalog...');
    const coursesRes = await fetch(`${BASE_URL}/courses`, { headers: winUser.headers });
    const coursesData = await coursesRes.json();
    assert(Array.isArray(coursesData) && coursesData.length === 2, 'Courses catalog returns 2 courses (windows & android)');

    const adminStatsRes = await fetch(`${BASE_URL}/admin/overview`, { headers: admin.headers });
    const adminStatsData = await adminStatsRes.json();
    assert(adminStatsData.users?.distribution && adminStatsData.users.distribution.windowsOnly >= 1,
      'Admin overview includes course distribution metrics');

    console.log(`\n========================================`);
    console.log(`Results: ${passed} passed, ${failed} failed`);
    console.log(`========================================\n`);

    await mongoose.disconnect();
    if (failed > 0) process.exit(1);
  } catch (err) {
    console.error('Fatal test error:', err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runTests();
