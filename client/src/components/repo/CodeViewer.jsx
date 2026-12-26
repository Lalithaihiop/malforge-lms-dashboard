import { useEffect, useRef } from 'react';

// ── Language → Prism class mapping ───────────────────────────
const PRISM_LANG = {
  javascript: 'javascript', jsx: 'jsx', typescript: 'typescript', tsx: 'tsx',
  python: 'python', ruby: 'ruby', go: 'go', rust: 'rust',
  c: 'c', cpp: 'cpp', csharp: 'csharp', java: 'java',
  php: 'php', bash: 'bash', powershell: 'powershell',
  html: 'html', css: 'css', scss: 'scss', json: 'json',
  xml: 'xml', yaml: 'yaml', sql: 'sql', markdown: 'markdown',
  docker: 'docker', makefile: 'makefile', ini: 'ini', toml: 'toml',
  text: 'plain',
};

export default function CodeViewer({ content, language, filename }) {
  const codeRef = useRef(null);

  useEffect(() => {
    // Prism is loaded via CDN in index.html — highlight if available
    if (codeRef.current && window.Prism) {
      window.Prism.highlightElement(codeRef.current);
    }
  }, [content, language]);

  const lines = (content || '').split('\n');
  const langClass = PRISM_LANG[language] || 'plain';

  return (
    <div className="code-viewer">
      {/* Header bar */}
      <div className="code-viewer-header">
        <span className="code-viewer-filename">{filename}</span>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <span className="code-viewer-lang">{language}</span>
          <span className="code-viewer-lines">{lines.length} lines</span>
        </div>
      </div>

      {/* Code block */}
      <div className="code-viewer-body">
        <div className="code-line-numbers" aria-hidden="true">
          {lines.map((_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <pre className={`code-pre language-${langClass}`}>
          <code ref={codeRef} className={`language-${langClass}`}>
            {content}
          </code>
        </pre>
      </div>
    </div>
  );
}
