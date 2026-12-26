/**
 * Enterprise Security & Integrity Test Suite for Quiz Subsystem
 *
 * Verifies:
 * 1. 100% Quiz Coverage: Every module card has an active quiz with 70% threshold.
 * 2. Zero Answer Leakage: GET /api/quizzes/module/:id hides correctOptionId & explanation.
 * 3. Course Enrollment RBAC: Cross-course quiz access blocked (HTTP 403).
 * 4. Completion Bypass Prevention: POST /api/cards/:id/progress blocked without passing quiz.
 * 5. Server-Side Grading & 70% Threshold Enforcement: Score calculated strictly on backend.
 * 6. Start/Submission Timestamps & Duration: Every attempt records startedAt, submittedAt, durationSeconds.
 * 7. Duplicate Submission Prevention: Concurrent/rapid submissions (< 1.5s) blocked (HTTP 409).
 * 8. Attempt Immutability: Attempts cannot be mutated, updated, or overwritten.
 * 9. Auto-Completion on Passing: Passing score (>= 70%) automatically completes module.
 * 10. Unlimited Retries: Failed attempts allow infinite retries and record attempts separately.
 * 11. Upcoming Module Auto-Provisioning: Creating a new module card auto-generates a quiz.
 */
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

const BASE_URL = 'http://localhost:5000/api';
const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_key_change_in_prod';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/malforge';

import User from './models/User.js';
import Card from './models/Card.js';
import Quiz from './models/Quiz.js';
import QuizAttempt from './models/QuizAttempt.js';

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

async function getUserToken(email) {
  const user = await User.findOne({ email });
  if (!user) throw new Error(`User not found: ${email}`);
  const token = jwt.sign({ id: user._id, v: user.tokenVersion }, JWT_SECRET, { expiresIn: '1h' });
  return {
    user,
    token,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  };
}

async function runQuizSecuritySuite() {
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('🔒 RUNNING ENTERPRISE QUIZ SECURITY & INTEGRITY TEST SUITE');
  console.log('═══════════════════════════════════════════════════════════════\n');

  await mongoose.connect(MONGO_URI);

  try {
    const admin = await getUserToken('admin@malforge.io');
    const winStudent = await getUserToken('student@malforge.io');
    const androidStudent = await getUserToken('android_student@malforge.io');

    // ─────────────────────────────────────────────────────────────
    // TEST 1: Quiz Coverage Across All Curriculum Modules
    // ─────────────────────────────────────────────────────────────
    console.log('1. Verifying 100% Quiz Coverage for Curriculum Modules...');
    const moduleCards = await Card.find({ section: 'modules' });
    assert(moduleCards.length > 0, `Found ${moduleCards.length} curriculum module cards`);

    let allCovered = true;
    for (const card of moduleCards) {
      const quiz = await Quiz.findOne({ card: card._id, isActive: true });
      if (!quiz || quiz.passingScore !== 70) {
        allCovered = false;
        break;
      }
    }
    assert(allCovered, 'Every module has an active Quiz with 70% passingScore configured');

    const winModule = await Card.findOne({ serialNumber: 'WIN-MOD-002' }); // Fresh module for testing
    const andModule = await Card.findOne({ serialNumber: 'AND-MOD-001' });
    assert(!!winModule && !!andModule, 'Test modules WIN-MOD-002 and AND-MOD-001 loaded');

    // ─────────────────────────────────────────────────────────────
    // TEST 2: Zero Answer Leakage Verification
    // ─────────────────────────────────────────────────────────────
    console.log('\n2. Verifying Zero Answer Leakage on Delivery (GET)...');
    const quizDeliveryRes = await fetch(`${BASE_URL}/quizzes/module/${winModule._id}`, {
      headers: winStudent.headers,
    });
    const quizDeliveryData = await quizDeliveryRes.json();

    assert(quizDeliveryRes.status === 200, 'Quiz questions delivered successfully (HTTP 200)');
    assert(quizDeliveryData.status === 'success', 'Response status is success');
    const questions = quizDeliveryData.data?.quiz?.questions;
    assert(Array.isArray(questions) && questions.length >= 1, `Delivered ${questions?.length} questions`);

    let leakedAnswer = false;
    let leakedExplanation = false;
    for (const q of questions) {
      if (q.correctOptionId !== undefined || q.correctOption !== undefined) leakedAnswer = true;
      if (q.explanation !== undefined) leakedExplanation = true;
    }
    assert(!leakedAnswer, 'ZERO ANSWER LEAKAGE: correctOptionId is strictly suppressed in response');
    assert(!leakedExplanation, 'EXPLANATION SUPPRESSION: explanation is hidden prior to submission');

    // ─────────────────────────────────────────────────────────────
    // TEST 3: Course Enrollment RBAC
    // ─────────────────────────────────────────────────────────────
    console.log('\n3. Testing Course Enrollment RBAC Protection...');
    // Windows student attempting Android quiz
    const crossAccessRes = await fetch(`${BASE_URL}/quizzes/module/${andModule._id}`, {
      headers: winStudent.headers,
    });
    assert(crossAccessRes.status === 403, 'Cross-course quiz delivery blocked (HTTP 403)');
    const crossAccessData = await crossAccessRes.json();
    assert(crossAccessData.code === 'COURSE_ACCESS_DENIED', 'Returned COURSE_ACCESS_DENIED code');

    // Windows student attempting to submit attempt to Android quiz
    const crossSubmitRes = await fetch(`${BASE_URL}/quizzes/module/${andModule._id}/attempt`, {
      method: 'POST',
      headers: winStudent.headers,
      body: JSON.stringify({ answers: [] }),
    });
    assert(crossSubmitRes.status === 403, 'Cross-course attempt submission blocked (HTTP 403)');

    // ─────────────────────────────────────────────────────────────
    // TEST 4: Direct Completion Bypass Prevention
    // ─────────────────────────────────────────────────────────────
    console.log('\n4. Testing Direct Completion Bypass Prevention...');
    // Ensure clean state for student on this card
    await QuizAttempt.deleteMany({ user: winStudent.user._id, card: winModule._id });
    await User.findByIdAndUpdate(winStudent.user._id, {
      $pull: { completedCards: winModule._id },
    });

    const bypassRes = await fetch(`${BASE_URL}/cards/${winModule._id}/progress`, {
      method: 'POST',
      headers: winStudent.headers,
    });
    assert(bypassRes.status === 403, 'Direct module completion blocked without passing quiz (HTTP 403)');
    const bypassData = await bypassRes.json();
    assert(bypassData.code === 'QUIZ_REQUIRED', 'Returned QUIZ_REQUIRED security code');

    // Verify card is NOT in user.completedCards
    const checkUser = await User.findById(winStudent.user._id);
    assert(!checkUser.completedCards.includes(winModule._id), 'Module NOT marked as completed in database');

    // ─────────────────────────────────────────────────────────────
    // TEST 5: Server-Side Grading, Duration & Timestamp Tracking (< 70% Fail)
    // ─────────────────────────────────────────────────────────────
    console.log('\n5. Testing Server-Side Grading: Submitting Failing Answers (< 70%)...');
    const rawQuiz = await Quiz.findOne({ card: winModule._id }).select('+questions.correctOptionId +questions.explanation');

    // Craft failing answers: deliberately select wrong option IDs
    const failingAnswers = rawQuiz.questions.map((q) => {
      const wrongOpt = q.options.find((o) => o._id.toString() !== q.correctOptionId.toString());
      return {
        questionId: q._id.toString(),
        selectedOptionId: wrongOpt._id.toString(),
      };
    });

    const startTime1 = new Date(Date.now() - 45000).toISOString(); // Started 45 seconds ago
    const failAttemptRes = await fetch(`${BASE_URL}/quizzes/module/${winModule._id}/attempt`, {
      method: 'POST',
      headers: winStudent.headers,
      body: JSON.stringify({
        answers: failingAnswers,
        startedAt: startTime1,
      }),
    });

    assert(failAttemptRes.status === 200, 'Attempt evaluated by backend (HTTP 200)');
    const failData = await failAttemptRes.json();
    assert(failData.data.score === 0, `Score is 0% as expected (got ${failData.data.score}%)`);
    assert(failData.data.passed === false, 'Evaluation passed is false (< 70%)');
    assert(failData.data.moduleCompleted === false, 'moduleCompleted is false');
    assert(failData.data.canRetry === true, 'canRetry is true (unlimited retries allowed)');
    assert(failData.data.durationSeconds >= 40 && failData.data.durationSeconds <= 50,
      `Duration tracked accurately: ${failData.data.durationSeconds}s (expected ~45s)`);
    assert(!!failData.data.startedAt && !!failData.data.submittedAt,
      'Both startedAt and submittedAt timestamps recorded in response');

    // Verify still not completed in DB
    const userAfterFail = await User.findById(winStudent.user._id);
    assert(!userAfterFail.completedCards.includes(winModule._id),
      'Module still incomplete in User.completedCards after failed attempt');

    // ─────────────────────────────────────────────────────────────
    // TEST 6: Rapid Duplicate Submission Protection
    // ─────────────────────────────────────────────────────────────
    console.log('\n6. Testing Rapid Duplicate Submission Protection...');
    const duplicateRes = await fetch(`${BASE_URL}/quizzes/module/${winModule._id}/attempt`, {
      method: 'POST',
      headers: winStudent.headers,
      body: JSON.stringify({
        answers: failingAnswers,
      }),
    });
    assert(duplicateRes.status === 409, 'Rapid duplicate submission rejected (HTTP 409)');
    const duplicateData = await duplicateRes.json();
    assert(duplicateData.code === 'DUPLICATE_SUBMISSION', 'Returned DUPLICATE_SUBMISSION error code');

    // Wait 1.6s so rate-guard clears for next valid attempt
    await new Promise((resolve) => setTimeout(resolve, 1600));

    // ─────────────────────────────────────────────────────────────
    // TEST 7: Attempt Record Immutability Enforcement
    // ─────────────────────────────────────────────────────────────
    console.log('\n7. Testing Quiz Attempt Immutability Enforcement...');
    const attempt1InDb = await QuizAttempt.findOne({ user: winStudent.user._id, card: winModule._id });
    assert(!!attempt1InDb, 'Attempt #1 retrieved from database');

    let updateBlocked = false;
    try {
      await QuizAttempt.updateOne({ _id: attempt1InDb._id }, { score: 100, passed: true });
    } catch (err) {
      updateBlocked = true;
    }
    assert(updateBlocked, 'Direct updateOne on QuizAttempt rejected by immutability hook');

    // Verify document was not modified
    const attempt1Reloaded = await QuizAttempt.findById(attempt1InDb._id);
    assert(attempt1Reloaded.score === 0 && attempt1Reloaded.passed === false,
      'Attempt record remains completely immutable in MongoDB');

    // ─────────────────────────────────────────────────────────────
    // TEST 8: Unlimited Retries & Auto-Completion on Pass (>= 70%)
    // ─────────────────────────────────────────────────────────────
    console.log('\n8. Testing Unlimited Retries & Auto-Completion on Pass (>= 70%)...');
    // Craft passing answers: 100% correct
    const passingAnswers = rawQuiz.questions.map((q) => ({
      questionId: q._id.toString(),
      selectedOptionId: q.correctOptionId.toString(),
    }));

    const startTime2 = new Date(Date.now() - 30000).toISOString(); // Started 30 seconds ago
    const passAttemptRes = await fetch(`${BASE_URL}/quizzes/module/${winModule._id}/attempt`, {
      method: 'POST',
      headers: winStudent.headers,
      body: JSON.stringify({
        answers: passingAnswers,
        startedAt: startTime2,
      }),
    });

    assert(passAttemptRes.status === 200, 'Passing attempt graded (HTTP 200)');
    const passData = await passAttemptRes.json();
    assert(passData.data.score === 100, `Score is 100% (got ${passData.data.score}%)`);
    assert(passData.data.passed === true, 'passed is true');
    assert(passData.data.attemptNumber === 2, 'attemptNumber incremented to 2 (separate sequential record)');
    assert(passData.data.moduleCompleted === true, 'moduleCompleted is true');
    assert(passData.data.durationSeconds >= 25 && passData.data.durationSeconds <= 35,
      `Duration tracked accurately for attempt #2: ${passData.data.durationSeconds}s`);

    // Verify User model automatically includes the card
    const userAfterPass = await User.findById(winStudent.user._id);
    assert(userAfterPass.completedCards.includes(winModule._id),
      'AUTOMATIC COMPLETION: User.completedCards contains module after quiz pass');

    // ─────────────────────────────────────────────────────────────
    // TEST 9: Attempt History API & Separate Document Persistence
    // ─────────────────────────────────────────────────────────────
    console.log('\n9. Testing Separate Attempt Persistence & History API...');
    const historyRes = await fetch(`${BASE_URL}/quizzes/module/${winModule._id}/history`, {
      headers: winStudent.headers,
    });
    const historyData = await historyRes.json();
    assert(historyRes.status === 200, 'Quiz history endpoint returned 200');
    const attempts = historyData.data?.attempts;
    assert(Array.isArray(attempts) && attempts.length === 2,
      `History contains exactly 2 separate attempts (got ${attempts?.length})`);

    // Verify fields on each separate attempt record
    const att2 = attempts[0]; // Newest first
    const att1 = attempts[1];
    assert(att2.attemptNumber === 2 && att2.score === 100 && att2.passed === true,
      'Attempt #2 record preserved: attemptNumber=2, score=100%, passed=true');
    assert(att1.attemptNumber === 1 && att1.score === 0 && att1.passed === false,
      'Attempt #1 record preserved separately: attemptNumber=1, score=0%, passed=false');
    assert(att2.durationSeconds > 0 && att1.durationSeconds > 0,
      'Duration in seconds preserved on both attempts');
    assert(!!att2.startedAt && !!att2.submittedAt && !!att1.startedAt && !!att1.submittedAt,
      'Timestamps preserved on both attempts');

    // ─────────────────────────────────────────────────────────────
    // TEST 10: Upcoming Modules Automatically Provisioned with Quizzes
    // ─────────────────────────────────────────────────────────────
    console.log('\n10. Testing Upcoming Module Quiz Auto-Provisioning...');
    const uniqueSerial = `WIN-MOD-TEST-${Date.now().toString().slice(-4)}`;
    const newCardRes = await fetch(`${BASE_URL}/cards`, {
      method: 'POST',
      headers: admin.headers,
      body: JSON.stringify({
        title: 'Advanced Kernel Rootkit Mechanics',
        description: 'Deep dive into Windows kernel DKOM, SSDT hooking, and hypervisor-based rootkits.',
        serialNumber: uniqueSerial,
        complexity: 'Hard',
        section: 'modules',
        courseId: 'windows',
        githubUrl: 'https://github.com/malforge/kernel-rootkit',
      }),
    });

    assert(newCardRes.status === 201, 'Admin created new module card (HTTP 201)');
    const newCard = await newCardRes.json();

    const autoQuiz = await Quiz.findOne({ card: newCard._id, isActive: true });
    assert(!!autoQuiz, 'QUIZ AUTO-PROVISIONED: Upcoming module automatically has an associated quiz');
    assert(autoQuiz.passingScore === 70, 'Auto-provisioned quiz inherits 70% passing score standard');
    assert(autoQuiz.questions.length >= 3, `Auto-provisioned quiz has ${autoQuiz.questions.length} questions`);

    // Clean up test card
    await Card.findByIdAndDelete(newCard._id);
    await Quiz.deleteMany({ card: newCard._id });
    await QuizAttempt.deleteMany({ card: newCard._id });

    console.log('\n======================================================');
    console.log(`🎉 QUIZ TEST SUITE COMPLETE: ${passed} PASSED, ${failed} FAILED`);
    console.log('======================================================\n');

    await mongoose.disconnect();
    if (failed > 0) process.exit(1);
    process.exit(0);
  } catch (err) {
    console.error('Fatal test error:', err);
    await mongoose.disconnect();
    process.exit(1);
  }
}

runQuizSecuritySuite();
