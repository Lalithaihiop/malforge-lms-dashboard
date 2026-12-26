import { useState, useRef, useEffect } from 'react';
import { Button } from '../ui/Button';
import MarkdownViewer from './MarkdownViewer';

/**
 * FileEditor — Admin-only code editor with line numbers.
 * Uses a plain textarea with monospace styling for reliability.
 */
export default function FileEditor({ content, filename, language, onSave, onCancel, saving, value: controlledValue, onChange, hideActions = false }) {
  const [localValue, setLocalValue] = useState(content || '');
  const value = controlledValue === undefined ? localValue : controlledValue;
  const updateValue = nextValue => {
    if (onChange) onChange(nextValue);
    else setLocalValue(nextValue);
  };
  const textareaRef = useRef(null);
  const lineNumbersRef = useRef(null);
  const imageInputRef = useRef(null);
  const showMarkdownPreview = language === 'markdown'
    || /!\[[^\]]*\]\(data:image\/[\w.+-]+;base64,/i.test(value);

  const lines = value.split('\n');

  // Sync scroll between line numbers and textarea
  const handleScroll = () => {
    if (lineNumbersRef.current && textareaRef.current) {
      lineNumbersRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  // Auto-resize + tab support
  const handleKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      const newVal = value.substring(0, start) + '  ' + value.substring(end);
      updateValue(newVal);
      // Restore cursor position
      requestAnimationFrame(() => {
        e.target.selectionStart = e.target.selectionEnd = start + 2;
      });
    }
    // Ctrl+S / Cmd+S to save
    if ((e.ctrlKey || e.metaKey) && e.key === 's') {
      e.preventDefault();
      onSave(value);
    }
  };

  const insertImage = (file, selectionStart, selectionEnd) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const alt = file.name.replace(/\.[^.]+$/, '');
      const imageMarkup = `![${alt}](${reader.result})`;
      const textarea = textareaRef.current;
      const start = selectionStart ?? textarea?.selectionStart ?? value.length;
      const end = selectionEnd ?? textarea?.selectionEnd ?? start;
      const before = value.slice(0, start);
      const after = value.slice(end);
      const prefix = before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : '';
      const suffix = after && !after.startsWith('\n\n') ? (after.startsWith('\n') ? '\n' : '\n\n') : '';
      const insertion = `${prefix}${imageMarkup}${suffix}`;
      updateValue(`${before}${insertion}${after}`);
      requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        const cursor = start + insertion.length;
        textareaRef.current.focus();
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = cursor;
      });
    };
    reader.readAsDataURL(file);
  };

  const handlePaste = (event) => {
    const imageItem = Array.from(event.clipboardData?.items || []).find(item => item.type.startsWith('image/'));
    const imageFile = imageItem?.getAsFile();
    if (!imageFile) return;
    event.preventDefault();
    insertImage(imageFile, event.currentTarget.selectionStart, event.currentTarget.selectionEnd);
  };

  useEffect(() => {
    if (textareaRef.current) textareaRef.current.focus();
  }, []);

  return (
    <div className="file-editor">
      <div className="file-editor-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--warning)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
          <span style={{ color: 'var(--text-100)', fontWeight: 600, fontSize: '0.85rem' }}>
            Editing: {filename}
          </span>
          <span className="code-viewer-lang">{language}</span>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <input ref={imageInputRef} type="file" accept="image/*" hidden onChange={(event) => { insertImage(event.target.files?.[0]); event.target.value = ''; }} />
          <Button variant="secondary" size="sm" onClick={() => imageInputRef.current?.click()}>Insert image at cursor</Button>
        </div>
        {!hideActions && <div style={{ display: 'flex', gap: '0.5rem' }}>
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" onClick={() => onSave(value)} loading={saving}>
            💾 Save
          </Button>
        </div>}
      </div>

      <div className="file-editor-body">
        <div className="file-editor-lines" ref={lineNumbersRef} aria-hidden="true">
          {lines.map((_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="file-editor-textarea"
          value={value}
          onChange={(e) => updateValue(e.target.value)}
          onPaste={handlePaste}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
        />
      </div>

      {showMarkdownPreview && (
        <div className="file-editor-preview" aria-label="Markdown image preview">
          <div className="file-editor-preview-title">Live preview</div>
          <MarkdownViewer content={value} filename={filename} />
        </div>
      )}

      <div className="file-editor-footer">
        <span>{lines.length} lines</span>
        <span>·</span>
        <span>{new Blob([value]).size.toLocaleString()} bytes</span>
        <span>·</span>
        <span>Ctrl+S to save</span>
      </div>
    </div>
  );
}
