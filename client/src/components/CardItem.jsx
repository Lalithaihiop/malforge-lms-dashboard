import { useState } from 'react';
import { Badge } from './ui/Badge';
import { motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';

export default function CardItem({ card, index = 0 }) {
  const { user, toggleProgress } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const isCompleted = user?.completedCards?.includes(card._id);
  const openQuiz = () => navigate(`/quiz/${card._id}`, { state: { from: window.location.pathname } });

  const rawComplexity = (card?.complexity || 'Basics').toLowerCase();
  const complexityColor = rawComplexity === 'basics' ? 'green'
    : rawComplexity === 'medium' ? 'orange'
      : rawComplexity === 'hard' ? 'red'
        : 'neutral';

  const hasInternalRepo = !!card.internalRepoSlug;
  const hasGithubUrl = !!card.githubUrl;

  const [isToggling, setIsToggling] = useState(false);

  const handleToggle = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (isToggling) return;

    // Security Gate: Modules must be passed via quiz (>=70%) before completion can be marked
    if (!isCompleted && card.section === 'modules') {
      openQuiz();
      toast.error('Quiz completion is mandatory! You must achieve at least 70% on the quiz to complete this module.');
      return;
    }

    setIsToggling(true);
    try {
      await toggleProgress(card._id);
      toast.success(isCompleted ? 'Module marked as incomplete' : 'Module marked as completed! 🎉');
    } catch (err) {
      toast.error(err.message || 'Failed to update progress');
    } finally {
      setIsToggling(false);
    }
  };

  const btnContent = (
    <span className="text-zinc-300 group-hover:text-white transition-colors flex items-center gap-1.5">
      {hasInternalRepo ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" /></svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"></path></svg>
      )}
      <span className="font-semibold tracking-wide text-xs uppercase">
        {hasInternalRepo ? 'View Internal Repo' : 'View GitHub Repo'}
      </span>
      <span className="opacity-0 group-hover:opacity-100 transform translate-x-[-8px] group-hover:translate-x-0 transition-all">→</span>
    </span>
  );

  return (
    <>
      <motion.div
        className={`card-item card-border-${complexityColor} ${isCompleted ? 'card-completed' : ''}`}
        initial={{ opacity: 0, y: 30 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "0px 0px -40px 0px" }}
        transition={{
          type: "spring",
          stiffness: 100,
          damping: 15,
          delay: Math.min(index * 0.05, 0.4)
        }}
        whileHover={{
          scale: 1.01,
          y: -3,
          boxShadow: isCompleted
            ? "0 10px 20px -3px rgba(16, 185, 129, 0.15), 0 4px 6px -2px rgba(15, 23, 42, 0.05)"
            : "0 10px 20px -3px rgba(15, 23, 42, 0.08), 0 4px 6px -2px rgba(15, 23, 42, 0.04)",
          borderColor: isCompleted ? "#10b981" : "#c7d2fe"
        }}
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          border: `1px solid ${isCompleted ? '#a7f3d0' : '#e8edf4'}`,
          display: 'flex',
          flexDirection: 'column',
          position: 'relative',
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
          transition: 'border-color 0.25s ease, box-shadow 0.25s ease',
        }}
      >
        {/* Top ambient color strip */}
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '3px',
          background: isCompleted
            ? 'linear-gradient(90deg, #10b981, #06b6d4)'
            : complexityColor === 'green'
              ? 'linear-gradient(90deg, #10b981, transparent)'
              : complexityColor === 'orange'
                ? 'linear-gradient(90deg, #f59e0b, transparent)'
                : complexityColor === 'red'
                  ? 'linear-gradient(90deg, #ef4444, transparent)'
                  : 'transparent',
        }} />

        <div className="card-top" style={{ paddingTop: '0.25rem' }}>
          <span className="card-serial" style={{
            fontFamily: 'var(--font-mono)', fontSize: '0.78rem',
            color: isCompleted ? 'var(--success)' : 'var(--text-400)',
            fontWeight: 600, letterSpacing: '0.04em',
          }}>
            {card.serialNumber}
          </span>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{
              fontSize: '0.68rem',
              padding: '2px 7px',
              borderRadius: 'var(--r-full)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              background: (card.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(6, 182, 212, 0.12)',
              color: (card.courseId || 'windows') === 'android' ? '#10b981' : 'var(--accent-cyan)',
              border: `1px solid ${(card.courseId || 'windows') === 'android' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(6, 182, 212, 0.3)'}`
            }}>
              {(card.courseId || 'windows') === 'android' ? '🤖 Android' : '🪟 Windows'}
            </span>

            {/* Quiz Indicator Badge for Curriculum Modules */}
            {card.section === 'modules' && (
              <span
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openQuiz();
                }}
                style={{
                  fontSize: '0.68rem',
                  padding: '2px 8px',
                  borderRadius: 'var(--r-full)',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: isCompleted ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                  color: isCompleted ? '#10b981' : '#f59e0b',
                  border: `1px solid ${isCompleted ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  transition: 'transform 0.15s ease',
                }}
                title={isCompleted ? "Quiz Passed (Click to review)" : "Mandatory Quiz (Click to attempt)"}
              >
                {isCompleted ? 'Quiz Passed ✓' : '📝 Take Quiz'}
              </span>
            )}

            {isCompleted && (
              <Badge variant="success">Completed ✓</Badge>
            )}
            {hasInternalRepo && <Badge variant="active">Internal Repo</Badge>}
            <Badge variant={rawComplexity}>{card.complexity || 'Basics'}</Badge>
          </div>
        </div>

        <h3 className="card-title" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-100)', marginTop: '0.5rem', marginBottom: '0.6rem', lineHeight: 1.3 }}>
          {card.title}
        </h3>
        <p className="card-desc line-clamp-3" style={{ fontSize: '0.88rem', color: 'var(--text-300)', lineHeight: 1.55 }}>
          {card.description}
        </p>

        <div className="card-bottom" style={{ marginTop: 'auto', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '0.5rem' }}>
            {(hasInternalRepo || hasGithubUrl) && (
              hasInternalRepo ? (
                <Link
                  to={`/repo/${card.internalRepoSlug}`}
                  className="btn btn-ghost !px-0 group"
                  onClick={(e) => e.stopPropagation()}
                >
                  {btnContent}
                </Link>
              ) : (
                <a
                  href={card.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-ghost !px-0 group"
                  onClick={(e) => e.stopPropagation()}
                >
                  {btnContent}
                </a>
              )
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto' }}>
              {/* Take Quiz Action Button for Modules */}
              {card.section === 'modules' && (
                <button
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openQuiz();
                  }}
                  style={{
                    background: isCompleted ? 'rgba(16, 185, 129, 0.12)' : 'rgba(6, 182, 212, 0.15)',
                    border: `1px solid ${isCompleted ? 'rgba(16, 185, 129, 0.35)' : 'rgba(6, 182, 212, 0.4)'}`,
                    color: isCompleted ? '#10b981' : '#06b6d4',
                    padding: '5px 12px',
                    borderRadius: '7px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                    transition: 'all 0.2s ease',
                  }}
                  title="Open Technical Module Quiz"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <polyline points="14 2 14 8 20 8" />
                    <path d="m9 15 2 2 4-4" />
                  </svg>
                  {isCompleted ? 'Review Quiz' : 'Take Quiz'}
                </button>
              )}

              <motion.button
                whileTap={{ scale: 0.88 }}
                onClick={handleToggle}
                className={`btn-toggle-completion ${isCompleted ? 'active' : ''}`}
                disabled={isToggling}
                style={{
                  opacity: isToggling ? 0.5 : 1,
                  cursor: isToggling ? 'not-allowed' : 'pointer',
                }}
                title={
                  isCompleted
                    ? "Mark as incomplete"
                    : card.section === 'modules'
                      ? "Mandatory: Pass quiz with >= 70% to complete module"
                      : "Mark as completed"
                }
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </motion.button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Interactive Cyber Quiz Modal */}
    </>
  );
}
