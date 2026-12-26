import { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import FileTree from '../components/repo/FileTree';
import CodeViewer from '../components/repo/CodeViewer';
import MarkdownViewer from '../components/repo/MarkdownViewer';
import VideoViewer from '../components/repo/VideoViewer';
import FileEditor from '../components/repo/FileEditor';
import { Badge } from '../components/ui/Badge';
import { useToast } from '../components/Toast';
import QuizModal from '../components/QuizModal';

export default function RepoPage() {
  const { slug, '*': urlPath } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { authFetch, user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [repo, setRepo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // File viewer state
  const [selectedPath, setSelectedPath] = useState(null);
  const [fileContent, setFileContent] = useState(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [studentSidebarOpen, setStudentSidebarOpen] = useState(true);

  // Editor state (admin only)
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isQuizOpen, setIsQuizOpen] = useState(false);

  // Fetch repo + tree
  const fetchRepo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/repos/${slug}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to load repository');
      setRepo(data);

      // Auto-select README.md if it exists, or sync to urlPath
      if (urlPath) {
        setSelectedPath(urlPath);
      } else {
        const readme = data.tree?.find(
          (f) => f.type === 'file' && f.name.toLowerCase() === 'readme.md'
        );
        if (readme && !selectedPath) {
          setSelectedPath(readme.path);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [slug, authFetch, urlPath, selectedPath]);

  // Sync route changes directly to selectedPath
  useEffect(() => {
    if (urlPath && urlPath !== selectedPath) {
      setSelectedPath(urlPath);
    }
  }, [urlPath]);

  // On Tree Selection, push router state
  const handleSelectPath = (path) => {
    if (path !== selectedPath) {
      navigate(`/repo/${slug}/${path}`, { state: location.state });
    }
  };

  useEffect(() => {
    fetchRepo();
  }, [fetchRepo]);

  // Fetch file content when selection changes
  useEffect(() => {
    if (!selectedPath || !repo) return;
    setFileLoading(true);
    setEditing(false);
    authFetch(`/repos/${slug}/file/${selectedPath}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.message) throw new Error(data.message);
        setFileContent(data);
      })
      .catch(() => setFileContent(null))
      .finally(() => setFileLoading(false));
  }, [selectedPath, slug, authFetch, repo]);

  // Save file (admin)
  const handleSave = async (newContent) => {
    setSaving(true);
    try {
      const res = await authFetch(`/repos/${slug}/files`, {
        method: 'PUT',
        body: JSON.stringify({ path: selectedPath, content: newContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success('File saved');
      setEditing(false);
      // Refresh file content
      setFileContent({ ...fileContent, content: newContent, size: new Blob([newContent]).size });
      fetchRepo();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Format bytes
  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  // ── Loading state ───────────────────────────────────────────
  if (isAdmin && loading) {
    return (
      <div className="page">
        <div className="loading-container">
          <div className="spinner" />
          <span className="loading-text">Loading repository...</span>
        </div>
      </div>
    );
  }

  // ── Error state ─────────────────────────────────────────────
  if (isAdmin && (error || !repo)) {
    return (
      <div className="page">
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '5rem 1rem', textAlign: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: 16, background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1.5rem' }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--accent-primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
          </div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.5rem' }}>Repository Not Found</h3>
          <p style={{ color: 'var(--text-400)', maxWidth: 400 }}>{error || 'The requested repository does not exist.'}</p>
          <Link to="/" className="btn btn-secondary" style={{ marginTop: '1.5rem' }}>← Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  const isMarkdown = fileContent?.language === 'markdown'
    || /!\[[^\]]*\]\(data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,/i.test(fileContent?.content || '');
  const isVideo = !!fileContent?.isVideo;
  const repositoryName = repo?.name || slug;
  const returnTo = location.state?.returnTo;
  const goBack = () => navigate(returnTo?.pathname || '/repositories');

  if (!isAdmin) {
    return (
      <main className="student-repo-workspace">
        <header className="student-repo-topbar">
          <button
            type="button"
            className="student-repo-sidebar-toggle"
            onClick={() => setStudentSidebarOpen(open => !open)}
            aria-label={studentSidebarOpen ? 'Hide file structure' : 'Show file structure'}
            title={studentSidebarOpen ? 'Hide file structure' : 'Show file structure'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M14 9l-3 3 3 3" />
            </svg>
          </button>
          <Link to="/" className="student-repo-home">Malforge</Link>
          <span className="student-repo-divider">/</span>
          <span className="student-repo-name">{repositoryName}</span>
          {selectedPath && <><span className="student-repo-divider">/</span><span className="student-repo-path">{selectedPath}</span></>}
          <span className="student-repo-readonly"><span />View only</span>
          <button type="button" className="student-repo-close" onClick={goBack} aria-label="Back to repositories" title="Back to repositories">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6M9 12h12" />
            </svg>
            <span>Back</span>
          </button>
        </header>

        <div className={`student-repo-body${studentSidebarOpen ? '' : ' is-sidebar-hidden'}`}>
          {studentSidebarOpen && (
            <aside className="student-repo-sidebar">
              <div className="student-repo-sidebar-title">Explorer <span>…</span></div>
              <button type="button" className="student-repo-root" onClick={() => setStudentSidebarOpen(true)}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m7 10 5 5 5-5" /></svg>
                <span>{repositoryName}</span>
              </button>
              <div className="student-repo-tree-scroll">
                <FileTree tree={repo?.tree || []} selected={selectedPath} onSelect={handleSelectPath} />
              </div>
            </aside>
          )}

          <section className="student-repo-content" aria-label="Repository file viewer">
            {error ? (
              <div className="student-repo-empty"><h2>Repository unavailable</h2><p>{error}</p></div>
            ) : loading || !repo ? (
              <div className="student-repo-empty"><div className="spinner" /><p>Loading repository…</p></div>
            ) : !selectedPath ? (
              <div className="student-repo-empty"><span>⌘</span><h2>Select a file to view</h2><p>Choose a file from the Explorer to view its contents.</p></div>
            ) : fileLoading ? (
              <div className="student-repo-empty"><div className="spinner" /><p>Loading file…</p></div>
            ) : !fileContent ? (
              <div className="student-repo-empty"><h2>File unavailable</h2><p>This file could not be loaded. Select another file or refresh the page.</p></div>
            ) : (
              <>
                <div className="student-repo-filebar">
                  <div className="student-repo-filetab">
                    <span className="student-repo-file-icon">{fileContent.language === 'markdown' ? 'M↓' : '▤'}</span>
                    <span>{fileContent.name}</span>
                    <span className="student-repo-language">{fileContent.language || 'text'}</span>
                  </div>
                  <span className="student-repo-readonly-label">READ ONLY</span>
                </div>
                <div className="student-repo-viewer">
                  {isVideo
                    ? <VideoViewer src={fileContent.mediaUrl} filename={fileContent.name} />
                    : isMarkdown
                    ? <MarkdownViewer content={fileContent.content} filename={fileContent.name} />
                    : <CodeViewer content={fileContent.content} language={fileContent.language} filename={fileContent.name} />}
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    );
  }

  return (
    <div className="page" style={{ gap: '1.5rem' }}>
      {/* ── Header ─────────────────────────────────────────── */}
      <div className="page-header">
        <div className="page-breadcrumb">
          <Link to="/">Dashboard</Link>
          <span>›</span>
          {repo.card && (
            <>
              <Link to={`/${repo.card.section}`}>{repo.card.section === 'modules' ? 'Modules' : 'Projects'}</Link>
              <span>›</span>
            </>
          )}
          <span>{repo.name}</span>
        </div>

        <div className="repo-header">
          <div className="repo-header-left">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-100)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
              </svg>
              <h1 className="page-title" style={{ fontSize: '1.75rem' }}>{repo.name}</h1>
            </div>
            {repo.description && (
              <p className="page-subtitle" style={{ fontSize: '0.95rem', marginTop: '0.25rem' }}>{repo.description}</p>
            )}
          </div>

          <div className="repo-header-stats">
            <div className="repo-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3" /><path d="M12 2v4m0 12v4m-7.07-3.93l2.83-2.83m8.48-8.48l2.83-2.83M2 12h4m12 0h4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83" /></svg>
              <span>{repo.defaultBranch}</span>
            </div>
            <div className="repo-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
              <span>{repo.fileCount} files</span>
            </div>
            <div className="repo-stat">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>
              <span>{formatBytes(repo.totalSize)}</span>
            </div>
            {repo.card && <Badge variant={repo.card.complexity?.toLowerCase()}>{repo.card.complexity}</Badge>}
            {repo.card && repo.card.section === 'modules' && (
              <button
                onClick={() => setIsQuizOpen(true)}
                style={{
                  background: user?.completedCards?.includes(repo.card._id) ? 'rgba(16, 185, 129, 0.15)' : 'rgba(6, 182, 212, 0.18)',
                  border: `1px solid ${user?.completedCards?.includes(repo.card._id) ? 'rgba(16, 185, 129, 0.4)' : 'rgba(6, 182, 212, 0.45)'}`,
                  color: user?.completedCards?.includes(repo.card._id) ? '#10b981' : '#06b6d4',
                  padding: '5px 12px',
                  borderRadius: '7px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.2s ease',
                }}
                title="Module Technical Assessment Quiz"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <path d="m9 15 2 2 4-4" />
                </svg>
                {user?.completedCards?.includes(repo.card._id) ? 'Quiz Passed ✓' : 'Take Module Quiz (70%)'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Main content: Tree + Viewer ─────────────────────── */}
      <div className="repo-layout">
        {/* Sidebar: File tree */}
        <div className="repo-sidebar">
          <div className="repo-sidebar-header">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-300)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
            </svg>
            <span>Files</span>
          </div>
          <FileTree
            tree={repo.tree}
            selected={selectedPath}
            onSelect={handleSelectPath}
          />
        </div>

        {/* Main: File viewer */}
        <div className="repo-main">
          {!selectedPath ? (
            <div className="repo-empty-viewer">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
              </svg>
              <p>Select a file from the tree to view its contents</p>
            </div>
          ) : fileLoading ? (
            <div className="repo-empty-viewer">
              <div className="spinner" />
              <p>Loading file...</p>
            </div>
          ) : !fileContent ? (
            <div className="repo-empty-viewer">
              <p style={{ color: 'var(--accent-primary)' }}>Failed to load file content</p>
            </div>
          ) : editing && isAdmin ? (
            <FileEditor
              content={fileContent.content}
              filename={fileContent.name}
              language={fileContent.language}
              onSave={handleSave}
              onCancel={() => setEditing(false)}
              saving={saving}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* Utility Toolbar */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-1)', padding: '0.5rem 1rem', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', flexWrap: 'wrap', gap: '0.5rem' }}>

                {/* Breadcrumbs */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: 'var(--text-300)' }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"></path></svg>
                  {selectedPath.split('/').map((part, idx, arr) => (
                    <span key={idx} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      {idx > 0 && <span style={{ opacity: 0.5 }}>/</span>}
                      <span style={{ color: idx === arr.length - 1 ? 'var(--text-100)' : 'inherit' }}>{part}</span>
                    </span>
                  ))}
                </div>

                {/* Actions */}
                {!isVideo && <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      navigator.clipboard.writeText(fileContent.content);
                      toast.success('Copied to clipboard');
                    }}
                    style={{ gap: '0.3rem' }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
                    Copy
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const blob = new Blob([fileContent.content], { type: 'text/plain' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = fileContent.name;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    style={{ gap: '0.3rem' }}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
                    Download
                  </button>

                  {isAdmin && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setEditing(true)}
                      style={{ gap: '0.3rem', marginLeft: '0.2rem' }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                      Edit
                    </button>
                  )}
                </div>}
              </div>

              {isVideo ? (
                <VideoViewer src={fileContent.mediaUrl} filename={fileContent.name} />
              ) : isMarkdown ? (
                <MarkdownViewer content={fileContent.content} filename={fileContent.name} />
              ) : (
                <CodeViewer content={fileContent.content} language={fileContent.language} filename={fileContent.name} />
              )}
            </div>
          )}
        </div>
      </div>

      {repo.card && (
        <QuizModal
          card={repo.card}
          isOpen={isQuizOpen}
          onClose={() => setIsQuizOpen(false)}
        />
      )}
    </div>
  );
}
