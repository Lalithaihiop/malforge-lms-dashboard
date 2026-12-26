import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const COURSE_NAMES = { windows: 'Windows Security', android: 'Android Security' };

export default function StudentCertificatesPage() {
  const { authFetch, user } = useAuth();
  const [certificates, setCertificates] = useState([]);
  const [courseStats, setCourseStats] = useState({});
  const [supportQueries, setSupportQueries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const profileResponse = await authFetch('/profile/me');
      const profileData = await profileResponse.json();
      if (!profileResponse.ok) throw new Error(profileData.message || 'Could not load your certificates.');
      setCertificates(profileData.profile?.certifications || []);
      setCourseStats(profileData.courseStats || {});
      try {
        const supportResponse = await authFetch('/support/mine');
        const supportData = await supportResponse.json();
        setSupportQueries(supportResponse.ok ? supportData.queries || [] : []);
      } catch {
        setSupportQueries([]);
      }
    } catch (loadError) {
      setError(loadError.message || 'Could not load your certificates.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => { load(); }, [load]);

  const eligibleCourses = (user?.enrolledCourses || []).filter(courseId => {
    const issued = certificates.some(certificate => String(certificate.course || '').toLowerCase() === courseId);
    return !issued && (courseStats[courseId]?.progressPercentage || 0) >= 70;
  });

  const findCertificateQuery = courseId => supportQueries.find(query => {
    const subject = String(query.subject || '').toLowerCase();
    return subject.includes('certificate') && subject.includes(courseId) && query.status !== 'Resolved';
  });

  return (
    <main className="page student-certificates-page">
      <header className="student-certificates-header">
        <div>
          <span className="student-certificates-eyebrow">ACHIEVEMENTS</span>
          <h1>My Certificates</h1>
          <p>Certificates issued for your completed courses appear here.</p>
        </div>
        <button type="button" className="student-certificates-refresh" onClick={load} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </header>

      {loading ? (
        <section className="student-certificates-state"><div className="spinner" /><p>Loading certificates…</p></section>
      ) : error ? (
        <section className="student-certificates-state is-error" role="alert">
          <h2>Certificates could not be loaded</h2><p>{error}</p>
          <button type="button" className="student-certificates-refresh" onClick={load}>Try again</button>
        </section>
      ) : certificates.length === 0 ? (
        <section className="student-certificates-state">
          <span className="student-certificates-icon"><Award size={24} /></span>
          <h2>No certificates yet</h2>
          <p>You don’t have any certificates right now. Any certificate issued to you will appear here.</p>
        </section>
      ) : (
        <section className="student-certificates-grid" aria-label="Issued certificates">
          {certificates.map(certificate => (
            <article key={certificate.credentialId} className="student-certificate-card">
              <span className="student-certificates-icon"><Award size={22} /></span>
              <h2>{certificate.title}</h2>
              <p>{COURSE_NAMES[String(certificate.course || '').toLowerCase()] || certificate.course || 'Course'} certificate</p>
              <span className="student-certificate-credential">Credential ID: {certificate.credentialId}</span>
              <span className="student-certificate-date">Issued {certificate.issuedAt ? new Date(certificate.issuedAt).toLocaleDateString() : '—'}</span>
              {certificate.certificateUrl && <a href={certificate.certificateUrl} target="_blank" rel="noreferrer">View certificate</a>}
            </article>
          ))}
        </section>
      )}

      {!loading && !error && eligibleCourses.length > 0 && (
        <section className="student-certificate-eligibility">
          <h2>Ready to request a certificate?</h2>
          <p>You’ve reached at least 70% progress in these courses. Send a query and the team will review your eligibility.</p>
          <div className="student-certificate-eligibility-list">
            {eligibleCourses.map(courseId => {
              const pendingQuery = findCertificateQuery(courseId);
              const progress = courseStats[courseId]?.progressPercentage || 0;
              return (
                <div className="student-certificate-eligibility-row" key={courseId}>
                  <span><strong>{COURSE_NAMES[courseId] || courseId}</strong><small>{progress}% course progress</small></span>
                  {pendingQuery ? (
                    <Link to="/support" state={{ selectedQueryId: pendingQuery._id }}>View request</Link>
                  ) : (
                    <Link to="/support" state={{ prefillQuery: {
                      subject: `Certificate request - ${COURSE_NAMES[courseId] || courseId}`,
                      message: `I have reached ${progress}% course progress in ${COURSE_NAMES[courseId] || courseId} and would like to request a certificate. Please review my eligibility.`,
                    } }}>Raise a query</Link>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && !error && eligibleCourses.length === 0 && certificates.length === 0 && (
        <p className="student-certificate-threshold">Certificate requests become available once you reach 70% course progress.</p>
      )}
    </main>
  );
}
