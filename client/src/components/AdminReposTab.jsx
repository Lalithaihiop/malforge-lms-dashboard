import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { createPortal } from 'react-dom';
import { Button } from './ui/Button';
import { Input, Select } from './ui/Input';
import { Table, Th, Td } from './ui/Table';
import FileTree from './repo/FileTree';
import FileEditor from './repo/FileEditor';
import VideoViewer from './repo/VideoViewer';

// ── Helpers ──────────────────────────────────────────────────
function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

function slugify(str) {
  return str.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

const EMPTY_REPO = { name: '', cardId: '', description: '' };

function getDirectoryItems(tree = [], directoryPath = '') {
  if (!directoryPath) return tree;
  const parts = directoryPath.split('/');
  let items = tree;
  for (const part of parts) {
    const directory = items.find(item => item.name === part && item.type === 'directory');
    if (!directory) return [];
    items = directory.children || [];
  }
  return items;
}

function filterFileTree(tree = [], query = '') {
  if (!query) return tree;
  const normalized = query.toLowerCase();
  return tree.reduce((matches, item) => {
    const children = filterFileTree(item.children || [], query);
    if (item.name.toLowerCase().includes(normalized) || children.length) {
      matches.push({ ...item, children });
    }
    return matches;
  }, []);
}

export default function AdminReposTab({ authFetch, toast, cards }) {
  const location = useLocation();
  const isCreateView = location.hash === '#create';
  const [repos, setRepos] = useState([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_REPO });
  const [creating, setCreating] = useState(false);

  // ── Search & Filter state ─────────────────────────────────────────────────
  const [repoSearch, setRepoSearch] = useState('');
  const [repoFilter, setRepoFilter] = useState(''); // 'has-files' | 'empty'

  // ── Memoised filtered repos ───────────────────────────────────────────────
  const filteredRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    return repos.filter(r => {
      if (q && !r.name.toLowerCase().includes(q) && !r.slug.toLowerCase().includes(q) && !(r.card?.title || '').toLowerCase().includes(q)) return false;
      if (repoFilter === 'has-files' && (r.fileCount || 0) === 0) return false;
      if (repoFilter === 'empty' && (r.fileCount || 0) > 0) return false;
      return true;
    });
  }, [repos, repoSearch, repoFilter]);

  const clearRepoFilters = () => { setRepoSearch(''); setRepoFilter(''); };
  const hasRepoFilter = repoSearch || repoFilter;

  // Expanded repo file manager
  const [expandedRepo, setExpandedRepo] = useState(null);
  const [repoDetail, setRepoDetail] = useState(null);
  const [directoryPath, setDirectoryPath] = useState('');
  const [treeSearch, setTreeSearch] = useState('');
  const [treeCollapsed, setTreeCollapsed] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);

  // New file form
  const [newFilePath, setNewFilePath] = useState('');
  const [newFileType, setNewFileType] = useState('file');
  const [newFileContent, setNewFileContent] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [creationMode, setCreationMode] = useState(null); // 'file' or 'directory'

  // Editing
  const [editingFile, setEditingFile] = useState(null);
  const [editContent, setEditContent] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [videoUploading, setVideoUploading] = useState(false);
  const [uploadLabel, setUploadLabel] = useState('');
  const oracle = repoDetail?.videoStorage === 'oci';
  const destination = oracle ? 'Oracle Object Storage' : 'local storage';
  const videoInputRef = useRef(null);

  // ── Fetch repos ────────────────────────────────────────────
  const fetchRepos = useCallback(async () => {
    setReposLoading(true);
    try {
      const res = await authFetch('/repos');
      const data = await res.json();
      setRepos(Array.isArray(data) ? data : []);
    } catch {
      setRepos([]);
    } finally {
      setReposLoading(false);
    }
  }, [authFetch]);

  useEffect(() => { fetchRepos(); }, [fetchRepos]);

  // ── Create repo ────────────────────────────────────────────
  const handleCreate = async (e) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    try {
      const res = await authFetch('/repos', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          cardId: form.cardId,
          description: form.description,
          slug: slugify(form.name),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || data.errors?.map(e => e.msg).join(', '));
      toast.success(`Repository "${data.name}" created`);
      setForm({ ...EMPTY_REPO });
      fetchRepos();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  // ── Delete repo ────────────────────────────────────────────
  const handleDeleteRepo = async (slug, name) => {
    if (!confirm(`Delete repository "${name}" and all its files? This cannot be undone.`)) return;
    try {
      const res = await authFetch(`/repos/${slug}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success('Repository deleted');
      if (expandedRepo === slug) {
        setExpandedRepo(null);
        setRepoDetail(null);
      }
      fetchRepos();
    } catch (err) {
      toast.error(err.message);
    }
  };

  // ── Expand/collapse repo file manager ──────────────────────
  const toggleExpand = async (slug) => {
    if (expandedRepo === slug) {
      setExpandedRepo(null);
      setRepoDetail(null);
      setDirectoryPath('');
      return;
    }
    setExpandedRepo(slug);
    setDirectoryPath('');
    setDetailLoading(true);
    try {
      const res = await authFetch(`/repos/${slug}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setRepoDetail(data);
    } catch (err) {
      toast.error(err.message);
      setExpandedRepo(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshDetail = async () => {
    if (!expandedRepo) return;
    try {
      const res = await authFetch(`/repos/${expandedRepo}`);
      const data = await res.json();
      if (res.ok) setRepoDetail(data);
    } catch { /* silent */ }
    fetchRepos();
  };

  // ── Create file/folder ─────────────────────────────────────
  const handleAddFile = async (e) => {
    e.preventDefault();
    if (!expandedRepo || addingFile) return;
    setAddingFile(true);
    try {
      const res = await authFetch(`/repos/${expandedRepo}/files`, {
        method: 'POST',
        body: JSON.stringify({ path: [directoryPath, newFilePath.trim()].filter(Boolean).join('/'), type: newFileType, content: newFileContent }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success(`${newFileType === 'directory' ? 'Folder' : 'File'} created`);
      setNewFilePath('');
      setNewFileContent('');
      setCreationMode(null);
      refreshDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAddingFile(false);
    }
  };

  // ── Edit file ──────────────────────────────────────────────
  const handleSelectFile = async (path) => {
    setEditingFile(path);
    setEditLoading(true);
    try {
      const res = await authFetch(`/repos/${expandedRepo}/file/${path}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setEditContent(data);
      setEditDraft(data.content || '');
    } catch (err) {
      toast.error(err.message);
      setEditingFile(null);
    } finally {
      setEditLoading(false);
    }
  };

  const handleSaveEdit = async (content) => {
    setSaving(true);
    try {
      const res = await authFetch(`/repos/${expandedRepo}/files`, {
        method: 'PUT',
        body: JSON.stringify({ path: editingFile, content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success('File saved');
      setEditingFile(null);
      setEditContent(null);
      setEditDraft('');
      refreshDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // ── Delete file ────────────────────────────────────────────
  const handleDeleteFile = async (path) => {
    try {
      const res = await authFetch(`/repos/${expandedRepo}/files`, {
        method: 'DELETE',
        body: JSON.stringify({ path }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success('Deleted');
      if (editingFile === path || editingFile?.startsWith(`${path}/`)) {
        setEditingFile(null);
        setEditContent(null);
      }
      if (directoryPath === path || directoryPath.startsWith(`${path}/`)) {
        setDirectoryPath(path.split('/').slice(0, -1).join('/'));
      }
      refreshDetail();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRenameFile = async (oldPath, isDir, newName) => {
    const oldName = oldPath.split('/').pop();
    if (!newName || newName === oldName) return;
    if (newName.includes('/')) { toast.error('Use a file or folder name without slashes.'); return; }

    const newPath = oldPath.substring(0, oldPath.lastIndexOf('/') + 1) + newName;
    try {
      const res = await authFetch(`/repos/${expandedRepo}/files/rename`, {
        method: 'PUT',
        body: JSON.stringify({ oldPath, newPath }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      toast.success('Renamed successfully');

      if (directoryPath === oldPath || directoryPath.startsWith(`${oldPath}/`)) {
        setDirectoryPath(`${newPath}${directoryPath.slice(oldPath.length)}`);
      }
      if (editingFile === oldPath || (editingFile && editingFile.startsWith(oldPath + '/'))) {
        setEditingFile(null);
        setEditContent(null);
      }
      refreshDetail();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleBulkUploadClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.webkitdirectory = true;
    input.multiple = true;
    input.onchange = async (e) => {
      const files = Array.from(e.target.files);
      if (!files.length) return;
      if (!confirm(`Upload ${files.length} files from this directory?`)) return;

      setBulkUploading(true);
      try {
        const payload = [];
        const videoFiles = [];
        for (const f of files) {
          if (f.webkitRelativePath.includes('.DS_Store') || f.webkitRelativePath.includes('.git/')) continue;
          const pathParts = f.webkitRelativePath.split('/');
          pathParts.shift(); // Remove the top-level folder name the user dropped
          if (pathParts.length === 0) continue;
          const relativePath = pathParts.join('/');
          if (/\.(mp4|m4v|webm|ogv|ogg|mov|avi|mkv)$/i.test(f.name)) {
            videoFiles.push({ file: f, path: relativePath });
          } else {
            let text = '';
            try { text = await f.text(); } catch { /* binary non-video files remain empty as before */ }
            payload.push({ path: relativePath, content: text });
          }
        }

        if (payload.length) {
          const res = await authFetch(`/repos/${expandedRepo}/upload`, {
            method: 'POST',
            body: JSON.stringify({ files: payload }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message);
          if (data.errors?.length) toast.error(`${data.errors.length} file(s) could not be uploaded.`);
        }
        for (const [index, item] of videoFiles.entries()) {
          await uploadRepositoryVideo(item.file, item.path, index, videoFiles.length);
        }
        if (payload.length || videoFiles.length) toast.success(`Upload complete: ${payload.length + videoFiles.length} file(s) processed.${videoFiles.length ? " Videos saved to " + destination + "." : ""}`);
        await refreshDetail();
        if (videoFiles.length) await handleSelectFile(videoFiles[videoFiles.length - 1].path);
      } catch (err) {
        await refreshDetail();
        toast.error(err.message || 'Batch upload failed');
      } finally {
        setUploadLabel('');
        setBulkUploading(false);
      }
    };
    input.click();
  };

  async function uploadRepositoryVideo(file, path, index, count) {
    if (!file.size) throw new Error(file.name + ' is empty.');
    if (file.size > (oracle ? 5 * 1024 ** 3 : 500 * 1024 ** 2)) {
      throw new Error(file.name + ' exceeds the ' + (oracle ? '5 GiB' : '500 MiB') + ' limit.');
    }
    setUploadLabel((index + 1) + ' of ' + count + ' - ' + file.name + ' (' + formatBytes(file.size) + ')');
    const encoded = path.split('/').map(encodeURIComponent).join('/');
    const response = await authFetch('/repos/' + expandedRepo + '/media/' + encoded, {
      method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(file.name + ': ' + (result.message || 'Upload failed. Please retry.'));
    if (result.file?.storageType !== repoDetail.videoStorage) {
      throw new Error('Storage settings changed. Refresh the repository to check the saved file.');
    }
  }

  const handleVideoUpload = async (event) => {
    const videos = Array.from(event.target.files || []);
    event.target.value = '';
    if (!videos.length || !expandedRepo) return;
    setVideoUploading(true);
    try {
      let lastUploadedPath = '';
      for (const [index, video] of videos.entries()) {
        const videoPath = [directoryPath, video.name].filter(Boolean).join('/');
        await uploadRepositoryVideo(video, videoPath, index, videos.length);
        lastUploadedPath = videoPath;
      }
      toast.success(`${videos.length} video${videos.length === 1 ? '' : 's'} saved to ${destination}.`);
      await refreshDetail();
      if (lastUploadedPath) await handleSelectFile(lastUploadedPath);
    } catch (err) {
      await refreshDetail();
      toast.error(err.message || 'Video upload failed.');
    } finally {
      setUploadLabel('');
      setVideoUploading(false);
    }
  };

  // Cards that don't already have a repo
  const availableCards = cards.filter(c => !repos.some(r => r.card?._id === c._id));
  const visibleFiles = repoDetail ? getDirectoryItems(repoDetail.tree, directoryPath) : [];

  return (
    <div className="animate-fade-in">
      {isCreateView && (
      <div className="admin-grid">
        {/* ── Premium Create Repo Form ──────────────────── */}
        <motion.div 
          className="admin-panel" 
          style={{ position: 'relative', overflow: 'hidden', padding: '2rem', border: '1px solid var(--border)', background: 'linear-gradient(145deg, var(--bg-1), var(--bg-0))', boxShadow: 'var(--shadow-lg)' }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        >
          {/* Subtle glow effect behind the card */}
          <div style={{ position: 'absolute', top: '-50px', right: '-50px', width: '150px', height: '150px', background: 'var(--accent-cyan)', filter: 'blur(100px)', opacity: 0.15, pointerEvents: 'none' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
            <div style={{ width: 40, height: 40, borderRadius: 'var(--r-md)', background: 'var(--bg-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid var(--border)' }}>
              <span style={{ fontSize: '1.25rem' }}>📦</span>
            </div>
            <div>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 600, color: 'var(--text-100)', letterSpacing: '-0.02em' }}>Create Repository</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-400)' }}>Initialize a new codebase environment.</p>
            </div>
          </div>
          
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.4rem' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Repository Name</label>
                <AnimatePresence>
                  {form.name && (
                    <motion.span 
                      initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}
                      style={{ fontSize: '0.75rem', color: 'var(--success)', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                      /{slugify(form.name)}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
              <Input
                name="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Windows Privilege Escalation"
                required
                style={{ backgroundColor: 'var(--bg-0)', borderColor: form.name ? 'var(--accent-cyan-dim)' : 'var(--border)' }}
              />
            </div>

            <div>
              <label className="form-label">Link to Card</label>
              <Select
                name="cardId"
                value={form.cardId}
                onChange={(e) => setForm({ ...form, cardId: e.target.value })}
                options={[
                  { value: '', label: '— Select a card —' },
                  ...availableCards.map(c => ({
                    value: c._id,
                    label: `${c.serialNumber} — ${c.title}`,
                  })),
                ]}
                required
                style={{ backgroundColor: 'var(--bg-0)' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.4rem' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Description</label>
                <span style={{ fontSize: '0.75rem', color: form.description.length > 400 ? 'var(--warning)' : 'var(--text-400)', fontFamily: 'var(--font-mono)' }}>
                  {form.description.length} / 500
                </span>
              </div>
              <textarea
                className="form-textarea"
                name="description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value.slice(0, 500) })}
                placeholder="Brief description of this repository..."
                style={{ height: '80px', backgroundColor: 'var(--bg-0)' }}
              />
            </div>

            <motion.div whileHover={{ scale: 1.01 }} whileTap={{ scale: 0.98 }}>
              <Button type="submit" variant="primary" style={{ width: '100%', height: '44px', fontWeight: 600, background: 'var(--text-100)', color: 'var(--bg-0)' }} loading={creating}>
                {creating ? 'Initializing Environment...' : 'Initialize Repository'}
              </Button>
            </motion.div>
          </form>
        </motion.div>

        {/* ── Stats ────────────────────────────────────── */}
        <div className="admin-panel">
          <div className="admin-panel-title">📊 Repository Overview</div>
          <div className="dash-stats-grid">
            <div className="dash-stat">
              <div className="dash-stat-value">{repos.length}</div>
              <div className="dash-stat-label">Total Repos</div>
            </div>
            <div className="dash-stat" style={{ borderColor: 'rgba(52,211,153,0.4)' }}>
              <div className="dash-stat-value" style={{ color: 'var(--success)' }}>
                {repos.reduce((sum, r) => sum + (r.fileCount || 0), 0)}
              </div>
              <div className="dash-stat-label">Total Files</div>
            </div>
            <div className="dash-stat">
              <div className="dash-stat-value" style={{ color: 'var(--accent-cyan)', fontSize: '1.5rem' }}>
                {formatBytes(repos.reduce((sum, r) => sum + (r.totalSize || 0), 0))}
              </div>
              <div className="dash-stat-label">Total Size</div>
            </div>
          </div>
        </div>
      </div>
      )}

      {!isCreateView && (
      <>
      {/* ── Repos Table ──────────────────────────────────────── */}
      <div className="admin-table-section" style={{ marginTop: '1.5rem', display: expandedRepo ? 'none' : undefined }}>
        <div className="admin-table-header">
          <h2>Repositories</h2>
          <span className="admin-table-count">{repos.length}</span>
        </div>

        {/* ── Repo Search & Filter Bar ──────────────────────────────────── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center', padding: '0.75rem 1rem', background: 'var(--bg-1)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', marginBottom: '1rem' }}>
          <div style={{ position: 'relative', flex: '1 1 220px', minWidth: 180 }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}>
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input value={repoSearch} onChange={e => setRepoSearch(e.target.value)} placeholder="Search by name, slug or linked card..."
              style={{ width: '100%', paddingLeft: '2rem', paddingRight: '0.75rem', height: 36, background: 'var(--bg-0)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', color: 'var(--text-100)', fontFamily: 'inherit', fontSize: '0.875rem', outline: 'none' }} />
          </div>

          {/* File count filter pills */}
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {[{ v: '', label: 'All' }, { v: 'has-files', label: 'Has Files' }, { v: 'empty', label: 'Empty' }].map(({ v, label }) => (
              <button key={v} onClick={() => setRepoFilter(v)}
                style={{ padding: '4px 12px', borderRadius: 'var(--r-full)', fontSize: '0.78rem', fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit', border: '1px solid', transition: 'all 0.15s',
                  background: repoFilter === v ? 'var(--accent-cyan-dim)' : 'var(--bg-0)',
                  color: repoFilter === v ? 'var(--accent-cyan)' : 'var(--text-400)',
                  borderColor: repoFilter === v ? 'rgba(6,182,212,0.35)' : 'var(--border)',
                }}>{label}</button>
            ))}
          </div>

          {/* Count + Clear */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginLeft: 'auto' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-400)', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>{filteredRepos.length}/{repos.length} shown</span>
            <AnimatePresence>
              {hasRepoFilter && (
                <motion.button initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
                  onClick={clearRepoFilters}
                  style={{ padding: '3px 10px', borderRadius: 'var(--r-full)', fontSize: '0.75rem', cursor: 'pointer', fontFamily: 'inherit', border: '1px solid var(--border)', background: 'var(--bg-0)', color: 'var(--text-300)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                  Clear
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>

        {reposLoading ? (
          <div className="loading-container">
            <div className="spinner" />
            <span className="loading-text">Loading repositories...</span>
          </div>
        ) : repos.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '4rem 1rem', textAlign: 'center' }}>
            <div style={{ width: 56, height: 56, borderRadius: 14, background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" /></svg>
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.25rem' }}>No repositories</h3>
            <p style={{ color: 'var(--text-400)', fontSize: '0.9rem' }}>Create a repository to get started.</p>
          </div>
        ) : filteredRepos.length === 0 ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '3rem 1rem', textAlign: 'center' }}>
            <div style={{ width: 48, height: 48, borderRadius: 12, background: 'var(--bg-2)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '0.75rem' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            </div>
            <h3 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-100)', marginBottom: '0.2rem' }}>No repositories match your filters</h3>
            <p style={{ color: 'var(--text-400)', fontSize: '0.85rem' }}>Try adjusting your search or clearing the active filters.</p>
            <button onClick={clearRepoFilters} style={{ marginTop: '0.75rem', padding: '6px 16px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg-1)', color: 'var(--text-300)', fontSize: '0.82rem', cursor: 'pointer', fontFamily: 'inherit' }}>Clear filters</button>
          </motion.div>
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Repository</Th>
                <Th>Linked Card</Th>
                <Th>Files</Th>
                <Th>Size</Th>
                <Th style={{ textAlign: 'right' }}>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {filteredRepos.map((repo) => (
                <tr key={repo._id}>
                  <Td>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-100)' }}>{repo.name}</div>
                      <div style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: 'var(--text-400)' }}>/{repo.slug}</div>
                    </div>
                  </Td>
                  <Td style={{ color: 'var(--text-300)', fontSize: '0.85rem' }}>
                    {repo.card ? `${repo.card.serialNumber} — ${repo.card.title}` : '—'}
                  </Td>
                  <Td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>{repo.fileCount || 0}</Td>
                  <Td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: 'var(--text-400)' }}>
                    {formatBytes(repo.totalSize)}
                  </Td>
                  <Td>
                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                      <Button variant="secondary" size="sm" onClick={() => toggleExpand(repo.slug)}>
                        {expandedRepo === repo.slug ? 'Collapse' : '📁 Manage'}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => handleDeleteRepo(repo.slug, repo.name)}>
                        Delete
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </div>

      {/* ── Expanded File Manager ─────────────────────────── */}
      {expandedRepo && createPortal((
        <div className="repo-fullscreen-editor" style={{ position: 'fixed', inset: 0, zIndex: 3000, margin: 0, padding: 0, border: 0, borderRadius: 0, display: 'flex', flexDirection: 'column', background: 'var(--bg-0)', color: 'var(--text-100)', overflow: 'hidden' }}>
          <div className="admin-panel-title" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)', background: 'var(--bg-1)' }}>
            📁 File Manager — <span style={{ fontFamily: 'var(--font-mono)' }}>/{expandedRepo}</span>
            <div className="repo-workspace-header-actions">
              {editingFile && editContent && <>
                {!editContent.isVideo && <button type="button" className="repo-header-action repo-header-action--save" title="Save file" aria-label="Save file" disabled={saving} onClick={() => handleSaveEdit(editDraft)}><svg viewBox="0 0 24 24"><path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-8h10v8"/></svg><span>Save</span></button>}
                <button type="button" className="repo-header-action" title="Cancel editing" aria-label="Cancel editing" disabled={saving} onClick={() => { setEditingFile(null); setEditContent(null); setEditDraft(''); }}><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg><span>Cancel</span></button>
              </>}
              <Button variant="secondary" size="sm" onClick={() => { setExpandedRepo(null); setRepoDetail(null); setEditingFile(null); setEditContent(null); setEditDraft(''); }}>Close editor</Button>
            </div>
          </div>

          {detailLoading ? (
            <div className="loading-container" style={{ padding: '2rem' }}>
              <div className="spinner" />
            </div>
          ) : repoDetail ? (
            <div className={`repo-workspace-grid ${treeCollapsed ? 'is-tree-collapsed' : ''}`} style={{ display: 'grid', gridTemplateColumns: treeCollapsed ? '0 minmax(0, 1fr)' : 'minmax(220px, 280px) minmax(0, 1fr)', gap: 0, flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {/* Tree sidebar */}
              <div className="repo-tree-sidebar" style={{ borderRight: '1px solid var(--border)', padding: '1rem 0.5rem', overflowY: 'auto', background: 'var(--bg-1)' }}>
                <div className="repo-tree-heading">
                  <span>⌄ Malforge</span>
                  <div className="repo-tree-toolbar">
                    <button type="button" title="New file" aria-label="New file" onClick={() => { setTreeSearch(''); setCreationMode(creationMode === 'file' ? null : 'file'); setNewFileType('file'); setNewFilePath(''); }}><svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16h16V8z"/><path d="M14 2v6h6M12 12v6m-3-3h6"/></svg></button>
                    <button type="button" title="New folder" aria-label="New folder" onClick={() => { setTreeSearch(''); setCreationMode(creationMode === 'directory' ? null : 'directory'); setNewFileType('directory'); setNewFilePath(''); }}><svg viewBox="0 0 24 24"><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v12H3z"/><path d="M12 10v7m-3.5-3.5h7"/></svg></button>
                    <button type="button" title="Upload folder" aria-label="Upload folder" disabled={bulkUploading || videoUploading} onClick={handleBulkUploadClick}><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5m5-5v12"/></svg></button>
                    <button type="button" title="Refresh files" aria-label="Refresh files" onClick={refreshDetail}><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0 2 5"/><path d="M20 4v7h-7"/></svg></button>
                    <button type="button" title={treeCollapsed ? 'Show file tree' : 'Collapse file tree'} aria-label={treeCollapsed ? 'Show file tree' : 'Collapse file tree'} onClick={() => setTreeCollapsed(!treeCollapsed)}><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d={treeCollapsed ? 'M9 4v16' : 'M15 4v16'}/></svg></button>
                  </div>
                </div>
                <button type="button" className="repo-video-upload" disabled={videoUploading || bulkUploading}
                  onClick={() => videoInputRef.current?.click()} title={'Upload to ' + (directoryPath || 'repository root')}>
                  <span>Upload video</span>
                  <small>{oracle ? 'Oracle / 5 GiB max' : 'Local / 500 MiB max'}</small>
                </button>
                <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-msvideo,video/x-matroska,.m4v,.mkv,.avi" multiple hidden onChange={handleVideoUpload} />
                <input className="repo-tree-search" value={treeSearch} onChange={event => setTreeSearch(event.target.value)} placeholder="Go to file" aria-label="Search repository files" />
                <FileTree
                  tree={filterFileTree(repoDetail.tree, treeSearch.trim())}
                  selected={editingFile}
                  selectedDirectory={directoryPath}
                  creatingIn={directoryPath}
                  creationMode={creationMode}
                  newFilePath={newFilePath}
                  onCreateChange={setNewFilePath}
                  onCreate={handleAddFile}
                  onCancelCreate={() => { setCreationMode(null); setNewFilePath(''); }}
                  onSelect={handleSelectFile}
                  onSelectDirectory={setDirectoryPath}
                  onDelete={handleDeleteFile}
                  onRename={handleRenameFile}
                />

                {/* Delete file button */}
                {editingFile && (
                  <div className="repo-selected-delete" style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
                    <Button variant="danger" size="sm" style={{ width: '100%' }} onClick={() => handleDeleteFile(editingFile)}>
                      🗑 Delete: {editingFile.split('/').pop()}
                    </Button>
                  </div>
                )}
              </div>

              {/* Editor area */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 0, minWidth: 0, minHeight: 0, padding: 0 }}>
                <div className="repo-workspace-breadcrumb">
                  {treeCollapsed && <button className="repo-show-tree-toggle" type="button" title="Show file tree" aria-label="Show file tree" onClick={() => setTreeCollapsed(false)}><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg></button>}
                  <button onClick={() => { setDirectoryPath(''); setEditingFile(null); setEditContent(null); }}>/{expandedRepo}</button>
                  {directoryPath.split('/').filter(Boolean).map((part, index, parts) => {
                    const path = parts.slice(0, index + 1).join('/');
                    return <span key={path}><span className="repo-breadcrumb-separator">/</span><button onClick={() => { setDirectoryPath(path); setEditingFile(null); setEditContent(null); }}>{part}</button></span>;
                  })}
                  {editingFile && <><span className="repo-breadcrumb-separator">/</span><span>{editingFile.split('/').pop()}</span></>}
                </div>
                {/* ── Animated Creation Input ── */}
                

                {/* ── Main View Area ── */}
                <div style={{ flex: 1, position: 'relative', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  {bulkUploading || videoUploading ? (
                    <motion.div 
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} 
                      style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'rgba(9, 9, 11, 0.8)', backdropFilter: 'blur(8px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}
                    >
                      <div className="spinner" style={{ width: 48, height: 48, borderWidth: 4, marginBottom: '1.5rem', borderColor: 'rgba(6, 182, 212, 0.2)', borderTopColor: 'var(--accent-cyan)' }} />
                      <h3 style={{ fontSize: '1.25rem', color: 'var(--text-100)', marginBottom: '0.5rem' }}>{uploadLabel ? 'Uploading to ' + destination : 'Uploading files...'}</h3>
                      <p style={{ color: 'var(--text-400)', fontSize: '0.9rem' }}>{uploadLabel || 'Keep this window open.'}</p>
                    </motion.div>
                  ) : null}

                  {editLoading ? (
                    <div className="loading-container" style={{ flex: 1, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg-1)' }}>
                      <div className="spinner" />
                      <span className="loading-text">Loading file...</span>
                    </div>
                  ) : editContent?.isVideo ? (
                    <div className="repo-fullscreen-code repo-video-admin-wrap" style={{ flex: 1, minHeight: 0, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'auto' }}>
                      <VideoViewer src={editContent.mediaUrl} filename={editContent.name} />
                    </div>
                  ) : editContent ? (
                <div className="repo-fullscreen-code" style={{ flex: 1, minHeight: 0, border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
                      <FileEditor
                        content={editContent.content}
                        value={editDraft}
                        onChange={setEditDraft}
                        filename={editContent.name}
                        language={editContent.language}
                        onSave={handleSaveEdit}
                        onCancel={() => { setEditingFile(null); setEditContent(null); setEditDraft(''); }}
                        saving={saving}
                        hideActions
                      />
                    </div>
                  ) : editingFile ? (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-1)', borderRadius: 'var(--r-md)', border: '1px dashed var(--border)', color: 'var(--text-400)' }}>
                      Cannot load file content. The selected item may be a directory.
                    </div>
                  ) : (
                    <div className="repo-directory-browser">
                      <div className="repo-directory-meta"><span>Name</span><span>Type</span><span>Size</span></div>
                      {directoryPath && <button className="repo-directory-row" onClick={() => { setDirectoryPath(directoryPath.split('/').slice(0, -1).join('/')); setEditingFile(null); setEditContent(null); }}><span className="repo-directory-name"><span className="repo-directory-icon">↰</span>..</span><span>Parent folder</span><span>—</span></button>}
                      {visibleFiles.map(item => <button key={item.path} className="repo-directory-row" onClick={() => item.type === 'directory' ? (setDirectoryPath(item.path), setEditingFile(null), setEditContent(null)) : handleSelectFile(item.path)}>
                        <span className="repo-directory-name"><span className={`repo-directory-icon ${item.type === 'directory' ? 'is-folder' : ''}`}>{item.type === 'directory' ? '▰' : '▤'}</span>{item.name}</span>
                        <span>{item.type === 'directory' ? 'Folder' : (item.language || 'File')}</span>
                        <span>{item.type === 'directory' ? '—' : formatBytes(item.size)}</span>
                      </button>)}
                      {visibleFiles.length === 0 && <div className="repo-directory-empty">This folder is empty. Use the actions above to add files or folders.</div>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ), document.body)}
      </>
      )}
    </div>
  );
}
