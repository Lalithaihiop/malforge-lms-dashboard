/**
 * MarkdownViewer — Lightweight custom markdown renderer.
 * Supports: headings, bold, italic, code blocks, inline code,
 * links, images, lists, blockquotes, horizontal rules, tables.
 * No external dependencies.
 */

function parseMarkdown(md) {
  if (!md) return '';
  let html = md;
  const imageTokens = [];

  // Preserve data-URI images while the other Markdown substitutions run.
  html = html.replace(/!\[([^\]]*)\]\((data:image\/[\w.+-]+;base64,[^)\s]+)\)/gi, (_, alt, src) => {
    const token = `@@MALFORGE_IMAGE_${imageTokens.length}@@`;
    imageTokens.push(`<img src="${src}" alt="${alt}" class="md-image" />`);
    return token;
  });

  // Fenced code blocks (```lang ... ```)
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const escaped = code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `<pre class="md-code-block"><code class="language-${lang || 'text'}">${escaped}</code></pre>`;
  });

  // Blockquotes
  html = html.replace(/^>\s+(.+)$/gm, '<blockquote class="md-blockquote">$1</blockquote>');

  // Tables
  html = html.replace(/^\|(.+)\|\s*\n\|[-| :]+\|\s*\n((?:\|.+\|\s*\n?)*)/gm, (match, headerRow, bodyRows) => {
    const headers = headerRow.split('|').map(h => h.trim()).filter(Boolean);
    const headHtml = headers.map(h => `<th>${h}</th>`).join('');
    const rows = bodyRows.trim().split('\n').map(row => {
      const cells = row.split('|').map(c => c.trim()).filter(Boolean);
      return `<tr>${cells.map(c => `<td>${c}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="md-table-wrap"><table class="md-table"><thead><tr>${headHtml}</tr></thead><tbody>${rows}</tbody></table></div>`;
  });

  // Headings
  html = html.replace(/^#### (.+)$/gm, '<h4 class="md-h4">$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h3 class="md-h3">$1</h3>');
  html = html.replace(/^## (.+)$/gm, '<h2 class="md-h2">$1</h2>');
  html = html.replace(/^# (.+)$/gm, '<h1 class="md-h1">$1</h1>');

  // Horizontal rule
  html = html.replace(/^---$/gm, '<hr class="md-hr" />');

  // Bold + italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');

  // Inline code
  html = html.replace(/`([^`]+)`/g, '<code class="md-inline-code">$1</code>');

  // Images with regular URLs
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" class="md-image" />');

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="md-link">$1</a>');

  // Unordered lists
  html = html.replace(/^[\s]*[-*]\s+(.+)$/gm, '<li class="md-li">$1</li>');
  html = html.replace(/((?:<li class="md-li">.*<\/li>\n?)+)/g, '<ul class="md-ul">$1</ul>');

  // Ordered lists
  html = html.replace(/^\d+\.\s+(.+)$/gm, '<li class="md-li-ordered">$1</li>');
  html = html.replace(/((?:<li class="md-li-ordered">.*<\/li>\n?)+)/g, '<ol class="md-ol">$1</ol>');

  // Paragraphs: wrap remaining lines that aren't already wrapped
  html = html.replace(/^(?!<[a-z]|$)(.+)$/gm, '<p class="md-p">$1</p>');

  html = html.replace(/@@MALFORGE_IMAGE_(\d+)@@/g, (_, index) => imageTokens[Number(index)] || '');

  return html;
}

export default function MarkdownViewer({ content, filename }) {
  const html = parseMarkdown(content);

  return (
    <div className="md-viewer">
      <div className="md-viewer-header">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
        </svg>
        <span>{filename}</span>
      </div>
      <div
        className="md-viewer-body"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
}
