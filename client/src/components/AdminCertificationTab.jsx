import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Award, FilePlus2, Search, Send, Users, BadgeCheck, ExternalLink } from 'lucide-react';

export default function AdminCertificationTab({ authFetch, toast, users }) {
  const [searchParams] = useSearchParams();
  const view = ['issue', 'issued'].includes(searchParams.get('view')) ? searchParams.get('view') : 'templates';
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('windows');
  const [certificateUrl, setCertificateUrl] = useState('');
  const [userId, setUserId] = useState('');
  const [certificateId, setCertificateId] = useState('');
  const [certificates, setCertificates] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [certificateSearch, setCertificateSearch] = useState('');
  const [certificateCourseFilter, setCertificateCourseFilter] = useState('all');
  const [issuedSearch, setIssuedSearch] = useState('');
  const [issuedCourseFilter, setIssuedCourseFilter] = useState('all');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [certificateResponse, issuedResponse] = await Promise.all([authFetch('/certificates'), authFetch('/certificates/issued')]);
      const [certificateData, issuedData] = await Promise.all([certificateResponse.json(), issuedResponse.json()]);
      if (!certificateResponse.ok) throw new Error(certificateData.message || 'Could not load certificates');
      if (!issuedResponse.ok) throw new Error(issuedData.message || 'Could not load issued certificates');
      setCertificates(certificateData.certificates || []);
      setAssignments(issuedData.assignments || []);
      setCertificateId(current => current || certificateData.certificates?.[0]?._id || '');
    } catch (error) { toast.error(error.message); }
  }, [authFetch, toast]);

  useEffect(() => { load(); }, [load]);

  const selectedCertificate = certificates.find(cert => cert._id === certificateId);
  const filteredCertificates = useMemo(() => certificates.filter(cert =>
    (certificateCourseFilter === 'all' || cert.course === certificateCourseFilter) &&
    cert.title.toLowerCase().includes(certificateSearch.trim().toLowerCase())
  ), [certificates, certificateCourseFilter, certificateSearch]);
  const filteredStudents = useMemo(() => (users || []).filter(student => {
    if (student.role === 'admin') return false;
    if (selectedCertificate && student.enrolledCourses?.length && !student.enrolledCourses.includes(selectedCertificate.course)) return false;
    const term = studentSearch.trim().toLowerCase();
    return !term || [student.username, student.email].some(value => String(value || '').toLowerCase().includes(term));
  }), [users, selectedCertificate, studentSearch]);
  const filteredAssignments = useMemo(() => assignments.filter(cert => {
    if (issuedCourseFilter !== 'all' && cert.course !== issuedCourseFilter) return false;
    const term = issuedSearch.trim().toLowerCase();
    return !term || [cert.title, cert.credentialId, cert.user?.username, cert.user?.email, cert.user?.fullName]
      .some(value => String(value || '').toLowerCase().includes(term));
  }), [assignments, issuedCourseFilter, issuedSearch]);

  const addCertificate = async event => {
    event.preventDefault();
    if (!title.trim()) return toast.error('Certificate name required');
    setBusy(true);
    try {
      const response = await authFetch('/certificates', { method: 'POST', body: JSON.stringify({ title, course, certificateUrl }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not create certificate');
      setTitle(''); setCertificateUrl(''); setCertificateId(data.certificate._id);
      toast.success('Certificate template saved');
      await load();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  };

  const assignCertificate = async event => {
    event.preventDefault();
    if (!userId || !certificateId) return toast.error('Choose a student and certificate');
    setBusy(true);
    try {
      const response = await authFetch('/certificates/assign', { method: 'POST', body: JSON.stringify({ userId, certificateId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not issue certificate');
      toast.success(`Certificate issued · ${data.certification.credentialId}`);
      setUserId('');
      await load();
    } catch (error) { toast.error(error.message); }
    finally { setBusy(false); }
  };

  return <div className="management-screen animate-fade-in">
    <header className="management-header">
      <div className="management-header-icon"><Award size={21} /></div>
      <div><p className="management-eyebrow">CERTIFICATE MANAGEMENT</p><h2>{view === 'templates' ? 'Add Certificate' : view === 'issue' ? 'Issue Certificates' : 'Issued Certificates'}</h2><p>{view === 'templates' ? 'Create reusable certificate templates for your course tracks.' : view === 'issue' ? 'Find a student and award the right course certificate.' : 'Search issued credentials and see which student received each one.'}</p></div>
    </header>
    <div className="management-stat-grid">
      <div className="management-stat"><span>Certificate templates</span><strong>{certificates.length}</strong><small><FilePlus2 size={14} /> Available to issue</small></div>
      <div className="management-stat"><span>Issued credentials</span><strong>{assignments.length}</strong><small><BadgeCheck size={14} /> Saved to student profiles</small></div>
      <div className="management-stat"><span>Course tracks</span><strong>2</strong><small><Award size={14} /> Windows and Android</small></div>
    </div>
    {view === 'templates' && <section className="management-surface" style={{ maxWidth: 820 }}>
      <div className="management-section-heading"><div><span className="management-kicker">NEW TEMPLATE</span><h3>Create a certificate</h3></div><span className="management-icon-chip"><FilePlus2 size={18} /></span></div>
      <form onSubmit={addCertificate} className="management-form">
        <label className="management-field"><span>Certificate name</span><input className="management-input" value={title} onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="e.g. Windows Security Specialist" required /></label>
        <label className="management-field"><span>Course track</span><select className="management-input" value={course} onChange={event => setCourse(event.target.value)}><option value="windows">Windows</option><option value="android">Android</option></select></label>
        <label className="management-field"><span>Certificate file link <small>(optional)</small></span><input className="management-input" type="url" value={certificateUrl} onChange={event => setCertificateUrl(event.target.value)} placeholder="https://…" /></label>
        <div className="management-form-actions"><span>Students can access the linked certificate from My Certificates.</span><button disabled={busy} type="submit" className="btn btn-primary management-primary-button"><FilePlus2 size={16} />{busy ? 'Saving…' : 'Save template'}</button></div>
      </form>
      <div className="management-list-heading" style={{ marginTop: '2rem' }}><div><span className="management-kicker">LIBRARY</span><h3>Certificate templates</h3></div><span className="management-count">{certificates.length} templates</span></div>
      {certificates.length === 0 ? <div className="management-empty"><span className="management-empty-icon"><Award size={22} /></span><h3>No templates yet</h3><p>Create a certificate template to make it available for issuance.</p></div> : <div className="certificate-template-list">{certificates.map(cert => <article className="certificate-template-row" key={cert._id}><span className="management-icon-chip"><Award size={17} /></span><div><strong>{cert.title}</strong><small>{cert.course} · Created {new Date(cert.createdAt).toLocaleDateString()}</small></div>{cert.certificateUrl && <a href={cert.certificateUrl} target="_blank" rel="noreferrer" className="management-icon-button" aria-label="Open certificate link"><ExternalLink size={16} /></a>}</article>)}</div>}
    </section>}

    {view === 'issue' && <section className="management-surface" style={{ maxWidth: 820 }}>
      <div className="management-section-heading"><div><span className="management-kicker">AWARD A CREDENTIAL</span><h3>Issue certificate to student</h3></div><span className="management-icon-chip"><Send size={18} /></span></div>
      {certificates.length === 0 ? <div className="management-empty"><span className="management-empty-icon"><Award size={22} /></span><h3>No templates available</h3><p>Add a certificate template before issuing one.</p></div> : <form onSubmit={assignCertificate} className="management-form">
        <label className="management-field"><span>Search templates</span><div className="management-input-icon"><Search size={16} /><input value={certificateSearch} onChange={event => setCertificateSearch(event.target.value)} placeholder="Search certificate name" /></div></label>
        <label className="management-field"><span>Template course filter</span><select className="management-input" value={certificateCourseFilter} onChange={event => setCertificateCourseFilter(event.target.value)}><option value="all">All courses</option><option value="windows">Windows</option><option value="android">Android</option></select></label>
        <label className="management-field"><span>Certificate template</span><select className="management-input" value={certificateId} onChange={event => setCertificateId(event.target.value)}><option value="">Select certificate</option>{filteredCertificates.map(cert => <option key={cert._id} value={cert._id}>{cert.title} ({cert.course})</option>)}</select></label>
        <label className="management-field"><span>Find student</span><div className="management-input-icon"><Search size={16} /><input value={studentSearch} onChange={event => setStudentSearch(event.target.value)} placeholder="Search by username or email" /></div></label>
        <label className="management-field"><span>Student {selectedCertificate ? `· ${selectedCertificate.course}` : ''}</span><select className="management-input" value={userId} onChange={event => setUserId(event.target.value)}><option value="">Select student</option>{filteredStudents.map(student => <option key={student._id} value={student._id}>{student.username} · {student.email}</option>)}</select></label>
        {filteredStudents.length === 0 && studentSearch && <p className="management-inline-empty"><Users size={16} /> No students match that search and course.</p>}
        <div className="management-form-actions"><span>Issuing creates a unique credential ID and adds it to the student’s profile.</span><button disabled={busy || !certificateId || !userId} type="submit" className="btn btn-primary management-primary-button"><Send size={16} />{busy ? 'Issuing…' : 'Issue certificate'}</button></div>
      </form>}
    </section>}

    {view === 'issued' && <section className="management-surface">
      <div className="management-list-heading"><div><span className="management-kicker">CREDENTIAL REGISTER</span><h3>Issued certificates</h3></div><span className="management-count">{filteredAssignments.length} shown</span></div>
      <div className="management-toolbar"><label className="management-search"><Search size={17} /><input type="search" value={issuedSearch} onChange={event => setIssuedSearch(event.target.value)} placeholder="Search student, email, certificate, or credential" /></label><select className="management-input" value={issuedCourseFilter} onChange={event => setIssuedCourseFilter(event.target.value)}><option value="all">All courses</option><option value="windows">Windows</option><option value="android">Android</option></select></div>
      {assignments.length === 0 ? <div className="management-empty"><span className="management-empty-icon"><BadgeCheck size={22} /></span><h3>No certificates issued</h3><p>Certificates you issue to students will appear here.</p></div> : filteredAssignments.length === 0 ? <div className="management-empty"><span className="management-empty-icon"><Search size={22} /></span><h3>No matching credentials</h3><p>Try a different student, certificate, or course filter.</p></div> : <div className="certificate-issued-list">{filteredAssignments.map(cert => <article key={cert.credentialId} className="certificate-issued-row"><div className="management-icon-chip"><BadgeCheck size={18} /></div><div className="certificate-issued-main"><strong>{cert.title}</strong><span>{cert.user?.fullName || cert.user?.username || 'Student'} · {cert.user?.email}</span></div><span className="management-pill neutral">{cert.course || 'windows'}</span><div className="certificate-issued-id"><code>{cert.credentialId}</code><small>{cert.issuedAt ? new Date(cert.issuedAt).toLocaleDateString() : ''}</small></div></article>)}</div>}
    </section>}
  </div>;
}
