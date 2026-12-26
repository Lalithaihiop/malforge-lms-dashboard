import { useLocation, useNavigate, useParams } from 'react-router-dom';
import QuizModal from '../components/QuizModal';

export default function QuizPage() {
  const { cardId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = location.state?.from || '/modules';

  return (
    <section className="page" style={{ maxWidth: 1100, margin: '0 auto', padding: '1.5rem 1rem 3rem' }}>
      <style>{`
        .quiz-inline { background: #f8fafc !important; border-radius: 18px; }
        .quiz-inline > div { max-width: 100% !important; max-height: none !important; }
        .quiz-inline > div > div { color: #1e293b !important; }
        .quiz-inline [style*="15, 23, 42"] { background: #f8fafc !important; }
        .quiz-inline [style*="255, 255, 255, 0.05"],
        .quiz-inline [style*="255, 255, 255, 0.08"],
        .quiz-inline [style*="255, 255, 255, 0.1"] { background: #f1f5f9 !important; }
        .quiz-inline h2, .quiz-inline h3, .quiz-inline p,
        .quiz-inline [style*="color: rgb(248, 250, 252)"],
        .quiz-inline [style*="color: rgb(241, 245, 249)"],
        .quiz-inline [style*="color: rgb(226, 232, 240)"],
        .quiz-inline [style*="color: rgb(148, 163, 184)"] { color: #334155 !important; }
        .quiz-inline input, .quiz-inline button { color-scheme: light; }
      `}</style>
      <QuizModal
        card={{ _id: cardId }}
        isOpen
        inline
        onClose={() => navigate(returnTo, { replace: true })}
      />
    </section>
  );
}
