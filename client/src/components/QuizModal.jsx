import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';

function formatDuration(seconds) {
  if (seconds === undefined || seconds === null) return '0s';
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSecs = s % 60;
  return `${mins}m ${remSecs}s`;
}

export default function QuizModal({ card, isOpen, onClose, onQuizPassed, inline = false }) {
  const { authFetch, markCardCompleted } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [quizData, setQuizData] = useState(null);
  const [userStats, setUserStats] = useState(null);
  const [error, setError] = useState(null);

  // Active quiz state
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({}); // { [questionId]: optionId }
  const [results, setResults] = useState(null); // Feedback object after submission
  const [startedAt, setStartedAt] = useState(null);

  // Attempt History view
  const [showHistory, setShowHistory] = useState(false);
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [certificateProgress, setCertificateProgress] = useState(null);
  const [certificateTicket, setCertificateTicket] = useState('');
  const [certificateNoticeDismissed, setCertificateNoticeDismissed] = useState(false);
  const [requestingCertificate, setRequestingCertificate] = useState(false);

  // Fetch quiz details on open
  const loadQuiz = useCallback(async () => {
    if (!card?._id) return;
    setLoading(true);
    setError(null);
    setResults(null);
    setCertificateProgress(null);
    setCertificateTicket('');
    setCertificateNoticeDismissed(false);
    setSelectedAnswers({});
    setCurrentQuestionIndex(0);
    setShowHistory(false);

    try {
      const res = await authFetch(`/quizzes/module/${card._id}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to initialize module quiz.');
      }

      setQuizData(data.data.quiz);
      setUserStats(data.data.userStats);
      setStartedAt(new Date().toISOString());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [card?._id, authFetch]);

  const fetchHistory = useCallback(async () => {
    if (!card?._id) return;
    setLoadingHistory(true);
    try {
      const res = await authFetch(`/quizzes/module/${card._id}/history`);
      const data = await res.json();
      if (res.ok) {
        setHistoryList(data.data?.attempts || []);
      }
    } catch (err) {
      console.error('Failed to load quiz history:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, [card?._id, authFetch]);

  useEffect(() => {
    if (isOpen) {
      loadQuiz();
    }
  }, [isOpen, loadQuiz]);

  const toggleHistory = () => {
    if (!showHistory) {
      fetchHistory();
    }
    setShowHistory((prev) => !prev);
  };

  if (!isOpen) return null;

  const handleSelectOption = (questionId, optionId) => {
    if (results) return; // Cannot modify after submission
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionId,
    }));
  };

  const handleNext = () => {
    if (quizData && currentQuestionIndex < quizData.questions.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  };

  const handleSubmit = async () => {
    if (!quizData || submitting) return;

    const unansweredCount = quizData.questions.filter(
      (q) => !selectedAnswers[q._id]
    ).length;

    if (unansweredCount > 0) {
      const confirmSubmit = window.confirm(
        `You have ${unansweredCount} unanswered question(s). Submitting now will grade them as incorrect. Do you want to continue?`
      );
      if (!confirmSubmit) return;
    }

    setSubmitting(true);
    try {
      const answersPayload = quizData.questions.map((q) => ({
        questionId: q._id,
        selectedOptionId: selectedAnswers[q._id] || null,
      })).filter((a) => a.selectedOptionId !== null);

      const res = await authFetch(`/quizzes/module/${card._id}/attempt`, {
        method: 'POST',
        body: JSON.stringify({
          answers: answersPayload,
          startedAt,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to submit quiz attempt.');
      }

      const outcome = data.data;
      setResults(outcome);

      if (outcome.passed) {
        markCardCompleted(card._id);
        if (onQuizPassed) onQuizPassed(card._id, outcome.score);
        try {
          const cardResponse = await authFetch(`/cards/${card._id}`);
          if (cardResponse.ok) {
            const completedCard = await cardResponse.json();
            const courseId = completedCard.courseId || 'windows';
            const profileResponse = await authFetch('/profile/me');
            if (profileResponse.ok) {
              const profileData = await profileResponse.json();
              const stats = profileData.courseStats?.[courseId];
              if (stats) {
                setCertificateProgress({
                  completed: stats.completedTotal || 0,
                  total: stats.totalCards || 0,
                  percent: stats.progressPercentage || 0,
                  courseId,
                });
              }
            }
          }
        } catch (progressError) {
          console.error('Could not calculate certificate eligibility:', progressError);
        }
        toast.success(`🎉 Quiz Passed with ${outcome.score}%! Module marked as completed.`);
      } else {
        toast.error(`Quiz score: ${outcome.score}%. Minimum passing threshold is ${outcome.passingScore}%. Unlimited retries available!`);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const requestCertificate = async () => {
    if (!certificateProgress || certificateProgress.percent < 70 || requestingCertificate) return;
    setRequestingCertificate(true);
    try {
      const response = await authFetch('/support', {
        method: 'POST',
        body: JSON.stringify({
          subject: `Certificate request — ${certificateProgress.courseId} course`,
          message: `I am requesting a certificate for the ${certificateProgress.courseId} course. My combined module and project completion is ${certificateProgress.percent}% (${certificateProgress.completed}/${certificateProgress.total} items). Please review my eligibility and issue the certificate if approved.`,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not create certificate request');
      setCertificateTicket(data.query?._id || 'submitted');
      toast.success('Certificate request submitted for review.');
    } catch (err) {
      toast.error(err.message || 'Could not submit certificate request.');
    } finally {
      setRequestingCertificate(false);
    }
  };

  const openCertificateQuery = () => navigate('/support', {
    state: {
      prefillQuery: {
        subject: `Certificate request — ${certificateProgress.courseId} course`,
        message: `I have completed ${certificateProgress.percent}% of the ${certificateProgress.courseId} course, including modules and projects (${certificateProgress.completed}/${certificateProgress.total} items). Please review my eligibility and issue my certificate if approved.`,
      },
    },
  });

  const handleRetake = () => {
    setResults(null);
    setSelectedAnswers({});
    setCurrentQuestionIndex(0);
    setShowHistory(false);
    setStartedAt(new Date().toISOString());
  };

  const questions = quizData?.questions || [];
  const currentQuestion = questions[currentQuestionIndex];
  const answeredCount = Object.keys(selectedAnswers).length;
  const progressPercent = questions.length > 0 ? Math.round(((currentQuestionIndex + 1) / questions.length) * 100) : 0;

  return (
    <div
      className={inline ? 'quiz-inline' : undefined}
      style={{
        position: inline ? 'relative' : 'fixed',
        inset: inline ? undefined : 0,
        zIndex: inline ? 'auto' : 9999,
        display: 'flex',
        alignItems: inline ? 'flex-start' : 'center',
        justifyContent: 'center',
        padding: inline ? '0' : '1rem',
        background: inline ? '#f8fafc' : 'rgba(0, 0, 0, 0.85)',
        backdropFilter: inline ? undefined : 'blur(10px)',
      }}
      onClick={(e) => {
        if (!inline && e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        transition={{ type: 'spring', damping: 25, stiffness: 300 }}
        style={{
          width: '100%',
          maxWidth: '840px',
          maxHeight: inline ? 'none' : '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: inline ? '#ffffff' : 'linear-gradient(145deg, #121318 0%, #0c0d12 100%)',
          border: inline ? '1px solid #e2e8f0' : '1px solid rgba(6, 182, 212, 0.3)',
          boxShadow: inline ? '0 12px 36px rgba(15, 23, 42, 0.08)' : '0 25px 50px -12px rgba(0, 0, 0, 0.8), 0 0 35px rgba(6, 182, 212, 0.15)',
          borderRadius: '16px',
          overflow: 'hidden',
          color: inline ? '#1e293b' : '#e2e8f0',
        }}
      >
        {/* Modal Top Header */}
        <div
          style={{
            padding: '1.25rem 1.75rem',
            background: 'rgba(15, 23, 42, 0.75)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'rgba(6, 182, 212, 0.15)',
                border: '1px solid rgba(6, 182, 212, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#06b6d4',
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <path d="m9 15 2 2 4-4" />
              </svg>
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono, monospace)',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#06b6d4',
                    letterSpacing: '0.05em',
                  }}
                >
                  {card.serialNumber}
                </span>
                <span
                  style={{
                    fontSize: '0.68rem',
                    padding: '2px 8px',
                    borderRadius: '12px',
                    background: (card.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(6, 182, 212, 0.15)',
                    color: (card.courseId || 'windows') === 'android' ? '#10b981' : '#06b6d4',
                    border: `1px solid ${(card.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`,
                    fontWeight: 600,
                  }}
                >
                  {(card.courseId || 'windows') === 'android' ? '🤖 Android Track' : '🪟 Windows Track'}
                </span>
              </div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#f8fafc' }}>
                {card.title} — Technical Assessment
              </h2>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {/* Attempt History Toggle */}
            <button
              onClick={toggleHistory}
              style={{
                background: showHistory ? 'rgba(6, 182, 212, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                border: `1px solid ${showHistory ? '#06b6d4' : 'rgba(255, 255, 255, 0.12)'}`,
                color: showHistory ? '#06b6d4' : '#94a3b8',
                padding: '5px 11px',
                borderRadius: '8px',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
                transition: 'all 0.15s ease',
              }}
              title="View your immutable attempt history"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              {showHistory ? 'Back to Quiz' : 'Attempt History'}
            </button>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
                fontSize: '0.75rem',
              }}
            >
              <span style={{ color: '#94a3b8' }}>Passing Standard:</span>
              <span style={{ color: '#10b981', fontWeight: 700 }}>
                {quizData?.passingScore || 70}% Required
              </span>
            </div>
            <button
              onClick={onClose}
              disabled={submitting}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94a3b8',
                cursor: submitting ? 'not-allowed' : 'pointer',
                transition: 'all 0.2s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.color = '#fff')}
              onMouseLeave={(e) => (e.currentTarget.style.color = '#94a3b8')}
              title="Close modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.75rem' }}>
          {loading && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 1rem' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  border: '3px solid rgba(6, 182, 212, 0.2)',
                  borderTopColor: '#06b6d4',
                  borderRadius: '50%',
                  animation: 'spin 0.8s linear infinite',
                  marginBottom: '1rem',
                }}
              />
              <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
              <div style={{ color: '#06b6d4', fontWeight: 600, fontSize: '0.95rem' }}>
                Establishing Secure Assessment Environment…
              </div>
              <div style={{ color: '#64748b', fontSize: '0.8rem', marginTop: '0.35rem' }}>
                Validating course enrollment and integrity tokens
              </div>
            </div>
          )}

          {error && !loading && (
            <div
              style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '1.5rem',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>⚠️</div>
              <h3 style={{ color: '#ef4444', margin: '0 0 0.5rem 0', fontSize: '1.1rem' }}>
                Quiz Access Gated
              </h3>
              <p style={{ color: '#cbd5e1', fontSize: '0.9rem', margin: '0 0 1rem 0' }}>{error}</p>
              <button
                onClick={onClose}
                style={{
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  color: '#fff',
                  padding: '8px 20px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Return to Curriculum
              </button>
            </div>
          )}

          {/* ATTEMPT HISTORY VIEW */}
          {showHistory && !loading && !error && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, color: '#f8fafc' }}>
                  Immutable Attempt History
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                  Every attempt recorded separately server-side
                </span>
              </div>

              {loadingHistory ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                  Loading attempt records…
                </div>
              ) : historyList.length === 0 ? (
                <div
                  style={{
                    background: 'rgba(15, 23, 42, 0.5)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '12px',
                    padding: '3rem 1.5rem',
                    textAlign: 'center',
                    color: '#94a3b8',
                  }}
                >
                  <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📋</div>
                  <h4 style={{ color: '#cbd5e1', margin: '0 0 0.5rem 0' }}>No attempts recorded yet</h4>
                  <p style={{ fontSize: '0.85rem', margin: 0 }}>
                    Take your first attempt! Unlimited retakes are enabled if needed.
                  </p>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table
                    style={{
                      width: '100%',
                      borderCollapse: 'collapse',
                      fontSize: '0.85rem',
                      textAlign: 'left',
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                          color: '#94a3b8',
                          fontSize: '0.75rem',
                          textTransform: 'uppercase',
                        }}
                      >
                        <th style={{ padding: '0.75rem 1rem' }}>Attempt #</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Timestamp</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Duration</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Questions</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Score</th>
                        <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historyList.map((att) => {
                        const dateStr = att.submittedAt || att.completedAt;
                        const formattedDate = dateStr
                          ? new Date(dateStr).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                          : '—';

                        return (
                          <tr
                            key={att.attemptNumber}
                            style={{
                              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                              background: att.passed ? 'rgba(16, 185, 129, 0.05)' : 'transparent',
                            }}
                          >
                            <td style={{ padding: '0.75rem 1rem', fontFamily: 'var(--font-mono, monospace)', fontWeight: 700, color: '#06b6d4' }}>
                              #{att.attemptNumber}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1' }}>
                              {formattedDate}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', color: '#a78bfa', fontFamily: 'var(--font-mono, monospace)' }}>
                              {formatDuration(att.durationSeconds)}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1' }}>
                              {att.correctCount} / {att.totalQuestions}
                            </td>
                            <td
                              style={{
                                padding: '0.75rem 1rem',
                                fontWeight: 800,
                                fontFamily: 'var(--font-mono, monospace)',
                                color: att.passed ? '#10b981' : '#f87171',
                              }}
                            >
                              {att.score}%
                            </td>
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <span
                                style={{
                                  fontSize: '0.72rem',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  fontWeight: 700,
                                  background: att.passed ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                  color: att.passed ? '#10b981' : '#f87171',
                                  border: `1px solid ${att.passed ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                                }}
                              >
                                {att.passed ? 'Passed (>=70%) ✓' : 'Failed (<70%)'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ACTIVE QUIZ QUESTION VIEW (Pre-submission) */}
          {!loading && !error && !results && !showHistory && currentQuestion && (
            <div>
              {/* Top Banner info */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '1.25rem',
                  fontSize: '0.85rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ color: '#94a3b8' }}>
                    Question <strong style={{ color: '#f8fafc' }}>{currentQuestionIndex + 1}</strong> of{' '}
                    <strong style={{ color: '#f8fafc' }}>{questions.length}</strong>
                  </span>
                  <span style={{ color: '#475569' }}>•</span>
                  <span style={{ color: answeredCount === questions.length ? '#10b981' : '#f59e0b' }}>
                    {answeredCount} of {questions.length} Answered
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      background: 'rgba(16, 185, 129, 0.1)',
                      color: '#10b981',
                      border: '1px solid rgba(16, 185, 129, 0.2)',
                      borderRadius: '6px',
                      padding: '2px 8px',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                    }}
                  >
                    Unlimited Retries Enabled
                  </span>
                </div>
              </div>

              {/* Progress bar */}
              <div
                style={{
                  width: '100%',
                  height: '4px',
                  background: 'rgba(255, 255, 255, 0.08)',
                  borderRadius: '4px',
                  overflow: 'hidden',
                  marginBottom: '1.5rem',
                }}
              >
                <div
                  style={{
                    width: `${progressPercent}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #06b6d4, #10b981)',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>

              {/* Question Stepper Pills */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.4rem',
                  marginBottom: '1.5rem',
                  flexWrap: 'wrap',
                }}
              >
                {questions.map((q, idx) => {
                  const isCurrent = idx === currentQuestionIndex;
                  const isAnswered = !!selectedAnswers[q._id];
                  return (
                    <button
                      key={q._id}
                      onClick={() => setCurrentQuestionIndex(idx)}
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        border: isCurrent
                          ? '2px solid #06b6d4'
                          : isAnswered
                            ? '1px solid rgba(16, 185, 129, 0.4)'
                            : '1px solid rgba(255, 255, 255, 0.1)',
                        background: isCurrent
                          ? 'rgba(6, 182, 212, 0.2)'
                          : isAnswered
                            ? 'rgba(16, 185, 129, 0.15)'
                            : 'rgba(255, 255, 255, 0.03)',
                        color: isCurrent
                          ? '#06b6d4'
                          : isAnswered
                            ? '#10b981'
                            : '#94a3b8',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      title={`Jump to Question ${idx + 1}`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>

              {/* Question Prompt */}
              <div
                style={{
                  background: 'rgba(15, 23, 42, 0.6)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '12px',
                  padding: '1.25rem 1.5rem',
                  marginBottom: '1.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono, monospace)',
                      fontSize: '0.75rem',
                      color: '#06b6d4',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                    }}
                  >
                    Question {currentQuestionIndex + 1}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Value: {currentQuestion.points || 1} pt
                  </span>
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 600, lineHeight: 1.5, color: '#f1f5f9' }}>
                  {currentQuestion.prompt}
                </div>
              </div>

              {/* Options List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelected = selectedAnswers[currentQuestion._id] === option._id;
                  const letter = String.fromCharCode(65 + optIdx); // A, B, C, D

                  return (
                    <motion.div
                      key={option._id}
                      whileHover={{ scale: 1.008 }}
                      whileTap={{ scale: 0.995 }}
                      onClick={() => handleSelectOption(currentQuestion._id, option._id)}
                      style={{
                        padding: '1rem 1.25rem',
                        borderRadius: '10px',
                        background: isSelected
                          ? 'rgba(6, 182, 212, 0.12)'
                          : 'rgba(30, 41, 59, 0.4)',
                        border: isSelected
                          ? '1px solid #06b6d4'
                          : '1px solid rgba(255, 255, 255, 0.08)',
                        boxShadow: isSelected
                          ? '0 0 15px rgba(6, 182, 212, 0.2)'
                          : 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '1rem',
                        transition: 'background 0.2s, border-color 0.2s, box-shadow 0.2s',
                      }}
                    >
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          background: isSelected ? '#06b6d4' : 'rgba(255, 255, 255, 0.05)',
                          border: isSelected ? 'none' : '1px solid rgba(255, 255, 255, 0.15)',
                          color: isSelected ? '#0f172a' : '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          fontFamily: 'var(--font-mono, monospace)',
                          flexShrink: 0,
                        }}
                      >
                        {letter}
                      </div>
                      <div
                        style={{
                          fontSize: '0.92rem',
                          color: isSelected ? '#ffffff' : '#cbd5e1',
                          lineHeight: 1.45,
                          flex: 1,
                        }}
                      >
                        {option.text}
                      </div>
                      {isSelected && (
                        <div style={{ color: '#06b6d4', display: 'flex', alignItems: 'center' }}>
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}

          {/* RESULTS VIEW (Post-submission) */}
          {results && !showHistory && (
            <div>
              {/* Score Banner */}
              <div
                style={{
                  borderRadius: '14px',
                  padding: '2rem 1.5rem',
                  textAlign: 'center',
                  background: results.passed
                    ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.18) 0%, rgba(6, 182, 212, 0.12) 100%)'
                    : 'linear-gradient(135deg, rgba(239, 68, 68, 0.18) 0%, rgba(245, 158, 11, 0.12) 100%)',
                  border: `1px solid ${results.passed ? 'rgba(16, 185, 129, 0.5)' : 'rgba(239, 68, 68, 0.4)'}`,
                  boxShadow: results.passed
                    ? '0 0 30px rgba(16, 185, 129, 0.15)'
                    : '0 0 30px rgba(239, 68, 68, 0.12)',
                  marginBottom: '2rem',
                }}
              >
                <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>
                  {results.passed ? '🛡️' : '⚠️'}
                </div>
                <h2
                  style={{
                    fontSize: '1.5rem',
                    fontWeight: 800,
                    margin: '0 0 0.5rem 0',
                    color: results.passed ? '#10b981' : '#f87171',
                  }}
                >
                  {results.passed
                    ? 'Assessment Passed — Module Completed!'
                    : 'Passing Threshold Not Reached'}
                </h2>
                <div
                  style={{
                    fontSize: '2.5rem',
                    fontWeight: 900,
                    color: results.passed ? '#34d399' : '#f87171',
                    fontFamily: 'var(--font-mono, monospace)',
                    marginBottom: '0.5rem',
                  }}
                >
                  {results.score}%
                </div>
                <p
                  style={{
                    color: '#94a3b8',
                    fontSize: '0.9rem',
                    margin: '0 auto',
                    maxWidth: '520px',
                    lineHeight: 1.5,
                  }}
                >
                  {results.passed
                    ? `Outstanding work! You scored ${results.score}%, exceeding the required ${results.passingScore}% minimum threshold. This module has been officially marked as completed.`
                    : `You scored ${results.score}%, but a minimum passing score of ${results.passingScore}% is required to complete this module. Don't worry — unlimited retries are enabled! Review the detailed explanations below and retake the quiz.`}
                </p>

                {results.passed && (
                  <div role="status" style={{ maxWidth: 620, margin: '1.25rem auto 0', padding: '1rem 1.1rem', borderRadius: 12, textAlign: 'left', background: certificateProgress?.percent >= 70 ? '#ecfdf5' : '#f8fafc', border: `1px solid ${certificateProgress?.percent >= 70 ? '#a7f3d0' : '#e2e8f0'}`, color: '#334155' }}>
                    {!certificateProgress ? (
                      <p style={{ margin: 0, color: '#475569', fontSize: '0.9rem' }}>Checking your combined module and project completion…</p>
                    ) : certificateProgress.percent >= 70 ? (
                      <>
                        <strong style={{ display: 'block', color: '#047857', marginBottom: 4 }}>Certificate eligible · {certificateProgress.percent}% complete</strong>
                        <p style={{ margin: '0 0 0.85rem', color: '#475569', fontSize: '0.88rem' }}>You’ve completed {certificateProgress.completed} of {certificateProgress.total} modules and projects. Request a certificate review from the admin team.</p>
                        {certificateTicket ? (
                          <p style={{ margin: 0, color: '#047857', fontWeight: 650 }}>Request ticket created. The admin team will review it before issuing a certificate.</p>
                        ) : (
                          <button type="button" onClick={requestCertificate} disabled={requestingCertificate} style={{ border: 0, borderRadius: 8, background: '#047857', color: '#fff', fontWeight: 700, padding: '0.65rem 1rem', cursor: requestingCertificate ? 'wait' : 'pointer' }}>
                            {requestingCertificate ? 'Submitting request…' : 'Raise certificate request ticket'}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <strong style={{ display: 'block', color: '#334155', marginBottom: 4 }}>Certificate progress · {certificateProgress.percent}%</strong>
                        <p style={{ margin: 0, color: '#64748b', fontSize: '0.88rem' }}>Reach 70% combined completion across modules and projects to request a certificate review. ({certificateProgress.completed}/{certificateProgress.total} complete.)</p>
                      </>
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '1.5rem',
                    marginTop: '1.25rem',
                    fontSize: '0.82rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ color: '#cbd5e1' }}>
                    Correct Answers:{' '}
                    <strong style={{ color: results.passed ? '#10b981' : '#f87171' }}>
                      {results.correctCount} / {results.totalQuestions}
                    </strong>
                  </span>
                  <span style={{ color: '#64748b' }}>•</span>
                  <span style={{ color: '#cbd5e1' }}>
                    Attempt: <strong style={{ color: '#06b6d4' }}>#{results.attemptNumber}</strong>
                  </span>
                  <span style={{ color: '#64748b' }}>•</span>
                  <span style={{ color: '#cbd5e1' }}>
                    Duration: <strong style={{ color: '#a78bfa' }}>{formatDuration(results.durationSeconds)}</strong>
                  </span>
                </div>
              </div>

              {/* Question Feedback Breakdown */}
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', color: '#f1f5f9' }}>
                Technical Explanation & Review
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {quizData.questions.map((q, idx) => {
                  const fb = results.feedback.find((f) => f.questionId === q._id);
                  const isCorrect = fb?.isCorrect;

                  return (
                    <div
                      key={q._id}
                      style={{
                        background: 'rgba(15, 23, 42, 0.65)',
                        border: `1px solid ${isCorrect ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                        borderRadius: '12px',
                        padding: '1.25rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono, monospace)',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#94a3b8',
                          }}
                        >
                          Question {idx + 1}
                        </span>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontWeight: 700,
                            background: isCorrect ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                            color: isCorrect ? '#10b981' : '#f87171',
                            border: `1px solid ${isCorrect ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                          }}
                        >
                          {isCorrect ? '✓ Correct (+1 pt)' : '✗ Incorrect (0 pts)'}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f8fafc', marginBottom: '0.75rem', lineHeight: 1.45 }}>
                        {q.prompt}
                      </div>

                      {/* Options review */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        {q.options.map((opt) => {
                          const isUserSelected = fb?.selectedOptionId === opt._id;
                          const isTrueCorrect = fb?.correctOptionId === opt._id;

                          let optBg = 'rgba(255, 255, 255, 0.02)';
                          let optBorder = 'rgba(255, 255, 255, 0.06)';
                          let optColor = '#94a3b8';

                          if (isTrueCorrect) {
                            optBg = 'rgba(16, 185, 129, 0.12)';
                            optBorder = '1px solid rgba(16, 185, 129, 0.4)';
                            optColor = '#34d399';
                          } else if (isUserSelected && !isCorrect) {
                            optBg = 'rgba(239, 68, 68, 0.12)';
                            optBorder = '1px solid rgba(239, 68, 68, 0.4)';
                            optColor = '#f87171';
                          }

                          return (
                            <div
                              key={opt._id}
                              style={{
                                padding: '0.65rem 0.85rem',
                                borderRadius: '8px',
                                background: optBg,
                                border: optBorder,
                                color: optColor,
                                fontSize: '0.85rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                              }}
                            >
                              <span>{opt.text}</span>
                              {isTrueCorrect && (
                                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#10b981' }}>
                                  ✓ Correct Option
                                </span>
                              )}
                              {isUserSelected && !isTrueCorrect && (
                                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#f87171' }}>
                                  ✗ Your Choice
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Explanation */}
                      {fb?.explanation && (
                        <div
                          style={{
                            background: 'rgba(6, 182, 212, 0.08)',
                            borderLeft: '3px solid #06b6d4',
                            borderRadius: '0 8px 8px 0',
                            padding: '0.75rem 1rem',
                            fontSize: '0.82rem',
                            color: '#94a3b8',
                            lineHeight: 1.5,
                          }}
                        >
                          <strong style={{ color: '#06b6d4', display: 'block', marginBottom: '0.2rem' }}>
                            Technical Explanation:
                          </strong>
                          {fb.explanation}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Action Bar */}
        <div
          style={{
            padding: '1.25rem 1.75rem',
            background: 'rgba(15, 23, 42, 0.75)',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          {showHistory ? (
            <button
              onClick={() => setShowHistory(false)}
              style={{
                background: 'rgba(6, 182, 212, 0.15)',
                border: '1px solid #06b6d4',
                color: '#06b6d4',
                padding: '9px 20px',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                marginLeft: 'auto',
              }}
            >
              Return to Active Quiz →
            </button>
          ) : !results ? (
            <>
              <button
                onClick={handlePrev}
                disabled={currentQuestionIndex === 0 || submitting}
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: currentQuestionIndex === 0 ? '#475569' : '#e2e8f0',
                  padding: '9px 18px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: currentQuestionIndex === 0 || submitting ? 'not-allowed' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                ← Previous
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                {currentQuestionIndex < questions.length - 1 ? (
                  <button
                    onClick={handleNext}
                    disabled={submitting}
                    style={{
                      background: 'rgba(6, 182, 212, 0.15)',
                      border: '1px solid #06b6d4',
                      color: '#06b6d4',
                      padding: '9px 20px',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    Next Question →
                  </button>
                ) : (
                  <button
                    onClick={handleSubmit}
                    disabled={submitting}
                    style={{
                      background: 'linear-gradient(135deg, #06b6d4, #10b981)',
                      border: 'none',
                      color: '#0f172a',
                      padding: '10px 24px',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      cursor: submitting ? 'not-allowed' : 'pointer',
                      boxShadow: '0 0 20px rgba(6, 182, 212, 0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      opacity: submitting ? 0.7 : 1,
                    }}
                  >
                    {submitting ? (
                      <>
                        <div
                          style={{
                            width: '16px',
                            height: '16px',
                            border: '2px solid #0f172a',
                            borderTopColor: 'transparent',
                            borderRadius: '50%',
                            animation: 'spin 0.8s linear infinite',
                          }}
                        />
                        Grading Server-Side…
                      </>
                    ) : (
                      <>
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Submit Assessment
                      </>
                    )}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              {results.passed ? (
                <button
                  onClick={onClose}
                  style={{
                    background: 'linear-gradient(135deg, #10b981, #06b6d4)',
                    border: 'none',
                    color: '#0f172a',
                    padding: '10px 24px',
                    borderRadius: '8px',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 0 20px rgba(16, 185, 129, 0.35)',
                    marginLeft: 'auto',
                  }}
                >
                  Done & Continue Curriculum ✓
                </button>
              ) : (
                <>
                  <button
                    onClick={onClose}
                    style={{
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      color: '#94a3b8',
                      padding: '9px 18px',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Close for Now
                  </button>
                  <button
                    onClick={handleRetake}
                    style={{
                      background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
                      border: 'none',
                      color: '#ffffff',
                      padding: '10px 24px',
                      borderRadius: '8px',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      boxShadow: '0 0 20px rgba(239, 68, 68, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="1 4 1 10 7 10" />
                      <polyline points="23 20 23 14 17 14" />
                      <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15" />
                    </svg>
                    Retake Quiz (Unlimited Retries)
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </motion.div>
      {inline && results?.passed && certificateProgress?.percent >= 70 && !certificateTicket && !certificateNoticeDismissed && (
        <div role="presentation" style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15, 23, 42, 0.52)', display: 'grid', placeItems: 'center', padding: 20, overflow: 'hidden' }}>
          <style>{`@keyframes certificate-ribbon-fall { 0% { transform: translateY(-15vh) rotate(0deg); opacity: 0; } 12% { opacity: 1; } 100% { transform: translateY(115vh) rotate(720deg); opacity: .9; } } .certificate-ribbon { position: absolute; top: -24px; width: 9px; height: 26px; border-radius: 3px; animation: certificate-ribbon-fall 3.6s linear infinite; pointer-events: none; } @media (prefers-reduced-motion: reduce) { .certificate-ribbon { animation: none; opacity: .65; } }`}</style>
          {[...Array(28)].map((_, index) => <span key={index} className="certificate-ribbon" style={{ left: `${(index * 37 + 8) % 100}%`, background: ['#34d399', '#fbbf24', '#60a5fa', '#f472b6', '#a78bfa'][index % 5], animationDelay: `-${(index % 12) * 0.27}s` }} />)}
          <section role="dialog" aria-modal="true" aria-labelledby="certificate-request-title" style={{ position: 'relative', zIndex: 1, width: 'min(460px, 100%)', background: '#ffffff', border: '1px solid #dbeafe', borderRadius: 18, padding: 28, textAlign: 'center', color: '#1e293b', boxShadow: '0 24px 70px rgba(15, 23, 42, 0.22)' }}>
            <div aria-hidden="true" style={{ fontSize: 36, marginBottom: 8 }}>🎉</div>
            <div style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', background: '#ecfdf5', color: '#047857', fontSize: 22, marginBottom: 16 }}>✓</div>
            <h2 id="certificate-request-title" style={{ margin: '0 0 8px', color: '#0f172a', fontSize: 20 }}>Congratulations! You’re eligible for a certificate</h2>
            <p style={{ margin: '0 0 20px', color: '#64748b', lineHeight: 1.6 }}>Your combined course completion is {certificateProgress.percent}%. Submit a certificate request ticket for the admin team to review. A certificate will only be issued after their approval.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" onClick={() => setCertificateNoticeDismissed(true)} style={{ padding: '10px 14px', border: '1px solid #cbd5e1', borderRadius: 9, background: '#fff', color: '#475569', fontWeight: 650, cursor: 'pointer' }}>Later</button>
              <button type="button" onClick={openCertificateQuery} style={{ padding: '10px 14px', border: 0, borderRadius: 9, background: '#047857', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Raise a certificate query</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
