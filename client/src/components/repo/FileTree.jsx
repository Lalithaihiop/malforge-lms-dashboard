import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

// ── File/folder icon by type + language ──────────────────────
function FileIcon({ type, language, name }) {
  if (type === 'directory') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--warning)" stroke="none">
        <path d="M2 6a2 2 0 012-2h5l2 2h9a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
      </svg>
    );
  }

  if (/\.(mp4|m4v|webm|ogv|ogg|mov|avi|mkv)$/i.test(name || '')) {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="14" height="14" rx="2" /><path d="m17 10 4-3v10l-4-3zM9 9l4 3-4 3z" />
      </svg>
    );
  }

  // Markdown
  if (language === 'markdown') {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#06b6d4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
      </svg>
    );
  }

  // Default file icon
  const langColors = {
    javascript: '#f7df1e', python: '#3776ab', c: '#555555', cpp: '#f34b7d',
    rust: '#dea584', go: '#00add8', java: '#b07219', ruby: '#701516',
    html: '#e34c26', css: '#563d7c', json: '#292929', bash: '#89e051',
    typescript: '#3178c6', jsx: '#61dafb', tsx: '#3178c6',
  };
  const color = langColors[language] || 'var(--text-400)';

  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
    </svg>
  );
}

// ── Format bytes ──────────────────────────────────────────────
function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

// ── Single tree node (recursive) ─────────────────────────────
function InlineCreateRow({ depth = 0, creationMode, newFilePath, onCreateChange, onCreate, onCancelCreate }) {
  return <form className="repo-tree-create-row" style={{ paddingLeft: `${depth * 16 + 30}px` }} onSubmit={onCreate}>
    <span className="repo-tree-create-icon">{creationMode === 'directory' ? '▰' : '▤'}</span>
    <input autoFocus value={newFilePath} onChange={e => onCreateChange(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onCancelCreate(); }} placeholder={creationMode === 'directory' ? 'Folder name' : 'File name'} aria-label={`New ${creationMode === 'directory' ? 'folder' : 'file'} name`} />
    <button type="submit" disabled={!newFilePath.trim()} title="Create" aria-label="Create">↵</button>
    <button type="button" onClick={onCancelCreate} title="Cancel" aria-label="Cancel">×</button>
  </form>;
}

function TreeNode({ item, depth = 0, selected, selectedDirectory, creatingIn, creationMode, newFilePath, onCreateChange, onCreate, onCancelCreate, onSelect, onSelectDirectory, onDelete, onRename }) {
  const [expanded, setExpanded] = useState(depth < 2);
  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState(item.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isDir = item.type === 'directory';
  const isSelected = isDir ? selectedDirectory === item.path : selected === item.path;
  const hasChildren = isDir && item.children && item.children.length > 0;

  useEffect(() => {
    if (isDir && creationMode && creatingIn === item.path) setExpanded(true);
  }, [isDir, creationMode, creatingIn, item.path]);

  const handleClick = () => {
    if (isDir) {
      setExpanded(!expanded);
      onSelectDirectory?.(item.path);
    } else {
      onSelect(item.path);
    }
  };

  return (
    <div>
      <div
        className={`repo-tree-node ${isSelected ? 'repo-tree-node--active' : ''}`}
        style={{ paddingLeft: `${depth * 16 + 12}px` }}
        onClick={handleClick}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && handleClick()}
      >
        {/* Expand chevron for directories */}
        {isDir ? (
          <svg
            width="14" height="14" viewBox="0 0 24 24" fill="none"
            stroke="var(--text-400)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            style={{ transition: 'transform 0.15s', transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)', flexShrink: 0 }}
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        ) : (
          <span style={{ width: 14, flexShrink: 0 }} />
        )}

        <FileIcon type={item.type} language={item.language} name={item.name} />

        <span className="repo-tree-name">{item.name}</span>

        {!isDir && item.size > 0 && (
          <span className="repo-tree-size">{formatBytes(item.size)}</span>
        )}

        <div className="repo-tree-actions" style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem', opacity: 0, transition: 'opacity 0.2s' }}>
          {onRename && (
            <button
              type="button"
              className="repo-tree-action"
              onClick={(e) => { e.stopPropagation(); setRenameValue(item.name); setRenaming(true); setConfirmDelete(false); }}
              title="Rename"
              style={{ color: 'var(--text-400)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </button>
          )}

          {onDelete && (
            <button
              type="button"
              className="repo-tree-action repo-tree-del-action"
              onClick={(e) => { e.stopPropagation(); setConfirmDelete(true); setRenaming(false); }}
              title={`Delete this ${isDir ? 'folder' : 'file'}`}
              style={{ color: 'var(--danger)' }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          )}
        </div>
      </div>

      {renaming && <form className="repo-tree-inline-form" onSubmit={e => { e.preventDefault(); if (renameValue.trim()) onRename(item.path, isDir, renameValue.trim()); setRenaming(false); }} onClick={e => e.stopPropagation()}>
        <input aria-label={`New name for ${item.name}`} value={renameValue} autoFocus onChange={e => setRenameValue(e.target.value)} />
        <button type="submit" disabled={!renameValue.trim()}>Save</button>
        <button type="button" onClick={() => setRenaming(false)}>Cancel</button>
      </form>}
      {confirmDelete && <div className="repo-tree-delete-confirm" onClick={e => e.stopPropagation()}>
        <span>Delete <strong>{item.name}</strong>?</span>
        <div><button type="button" onClick={() => setConfirmDelete(false)}>Cancel</button><button type="button" className="is-danger" onClick={() => { onDelete(item.path); setConfirmDelete(false); }}>Delete</button></div>
      </div>}

      {/* Children */}
      <AnimatePresence>
        {isDir && expanded && hasChildren && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15 }}
            style={{ overflow: 'hidden' }}
          >
            {item.children.map((child) => (
              <TreeNode
                key={child.path}
                item={child}
                depth={depth + 1}
                selected={selected}
                selectedDirectory={selectedDirectory}
                creatingIn={creatingIn}
                creationMode={creationMode}
                newFilePath={newFilePath}
                onCreateChange={onCreateChange}
                onCreate={onCreate}
                onCancelCreate={onCancelCreate}
                onSelect={onSelect}
                onSelectDirectory={onSelectDirectory}
                onDelete={onDelete}
                onRename={onRename}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      {isDir && expanded && creationMode && creatingIn === item.path && <InlineCreateRow depth={depth + 1} creationMode={creationMode} newFilePath={newFilePath} onCreateChange={onCreateChange} onCreate={onCreate} onCancelCreate={onCancelCreate} />}
    </div>
  );
}

// ── Main FileTree component ──────────────────────────────────
export default function FileTree({ tree, selected, selectedDirectory, creatingIn, creationMode, newFilePath, onCreateChange, onCreate, onCancelCreate, onSelect, onSelectDirectory, onDelete, onRename }) {
  if ((!tree || tree.length === 0) && !creationMode) {
    return (
      <div className="repo-tree-empty">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--text-500)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
        </svg>
        <span>No files yet</span>
      </div>
    );
  }

  return (
    <div className="repo-tree">
      {creationMode && !creatingIn && <InlineCreateRow creationMode={creationMode} newFilePath={newFilePath} onCreateChange={onCreateChange} onCreate={onCreate} onCancelCreate={onCancelCreate} />}
      {(tree || []).map((item) => (
        <TreeNode
          key={item.path}
          item={item}
          depth={0}
          selected={selected}
          selectedDirectory={selectedDirectory}
          creatingIn={creatingIn}
          creationMode={creationMode}
          newFilePath={newFilePath}
          onCreateChange={onCreateChange}
          onCreate={onCreate}
          onCancelCreate={onCancelCreate}
          onSelect={onSelect}
          onSelectDirectory={onSelectDirectory}
          onDelete={onDelete}
          onRename={onRename}
        />
      ))}
    </div>
  );
}
