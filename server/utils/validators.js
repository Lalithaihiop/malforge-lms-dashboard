/**
 * Shared validation helpers and constants
 */

// ── Valid enum values ──────────────────────────────────────
const VALID_SECTIONS = ['modules', 'projects'];
const VALID_COMPLEXITY = ['Basics', 'Medium', 'Hard'];
const VALID_ROLES = ['admin', 'user'];

// ── Password policy (CRITICAL-02) ──────────────────────────
// Min 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?])/;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_POLICY_MSG =
  'Password must be at least 8 characters with uppercase, lowercase, digit, and special character (!@#$%^&*…)';

// ── Regex escape (CRITICAL-04 — ReDoS prevention) ──────────
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ── Pagination clamping (CRITICAL-05) ───────────────────────
function clampPagination(page, limit, maxLimit = 200) {
  return {
    safePage: Math.max(parseInt(page, 10) || 1, 1),
    safeLimit: Math.min(Math.max(parseInt(limit, 10) || 50, 1), maxLimit),
  };
}

// ── GitHub URL validator ────────────────────────────────────
const GITHUB_URL_REGEX = /^https:\/\/github\.com\/.+/;

// ── Language detection from file extension ──────────────────
const EXTENSION_MAP = {
  js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
  c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cc: 'cpp',
  cs: 'csharp', java: 'java', kt: 'kotlin', swift: 'swift',
  php: 'php', pl: 'perl', lua: 'lua', r: 'r',
  sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash',
  ps1: 'powershell', psm1: 'powershell', bat: 'batch', cmd: 'batch',
  html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
  json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'toml',
  md: 'markdown', mdx: 'markdown', txt: 'text', rst: 'text',
  sql: 'sql', graphql: 'graphql', gql: 'graphql',
  dockerfile: 'docker', docker: 'docker',
  makefile: 'makefile', mk: 'makefile', cmake: 'cmake',
  ini: 'ini', cfg: 'ini', conf: 'ini', env: 'ini',
  asm: 'asm', s: 'asm', nasm: 'asm',
  vue: 'vue', svelte: 'svelte',
  proto: 'protobuf', tf: 'hcl',
  gitignore: 'text', editorconfig: 'ini', prettierrc: 'json',
};

function detectLanguage(filename) {
  if (!filename) return 'text';
  const lower = filename.toLowerCase();
  // Handle dotfiles and extensionless names
  if (lower === 'makefile' || lower === 'dockerfile') return EXTENSION_MAP[lower] || 'text';
  const ext = lower.split('.').pop();
  return EXTENSION_MAP[ext] || 'text';
}

// ── Slug generation ─────────────────────────────────────────
function slugify(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

module.exports = {
  VALID_SECTIONS,
  VALID_COMPLEXITY,
  VALID_ROLES,
  PASSWORD_REGEX,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MSG,
  GITHUB_URL_REGEX,
  EXTENSION_MAP,
  escapeRegex,
  clampPagination,
  detectLanguage,
  slugify,
};
