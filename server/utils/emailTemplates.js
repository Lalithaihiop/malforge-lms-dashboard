/**
 * MalForge LMS — Centralized Email HTML Templates
 *
 * All templates accept a data object and return a complete HTML string.
 * Templates are styled inline for maximum email client compatibility.
 * Brand colors are hardcoded (not CSS vars) since email clients strip <style> tags.
 */

// ── BRAND TOKENS ──────────────────────────────────────────────────────────────
const BRAND_BG = '#0d0d14';   // --bg-0
const BRAND_CARD = '#12121f';   // --bg-1
const BRAND_BORDER = '#1e1e30';   // --border
const BRAND_RED = '#e94560';   // --accent-primary
const BRAND_TEXT = '#e0e0ef';   // --text-100
const BRAND_MUTED = '#888899';   // --text-300
const BRAND_GREEN = '#34d399';   // --success
const BRAND_MONO = "'Courier New', Courier, monospace";

// ── HTML ESCAPE (prevents injection via user-controlled values) ───────────────
const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// ── LAYOUT HELPERS ────────────────────────────────────────────────────────────
const wrapper = (content) => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>MalForge LMS</title>
</head>
<body style="margin:0;padding:0;background-color:${BRAND_BG};font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:${BRAND_BG};padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0"
               style="max-width:600px;width:100%;background-color:${BRAND_CARD};
                      border:1px solid ${BRAND_BORDER};border-radius:12px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="padding:32px 40px 24px;border-bottom:1px solid ${BRAND_BORDER};text-align:center;">
              <span style="font-size:22px;font-weight:700;color:${BRAND_RED};
                           letter-spacing:0.08em;text-transform:uppercase;">
                MAL<span style="color:${BRAND_TEXT};">FORGE</span>
              </span>
              <p style="margin:6px 0 0;font-size:11px;color:${BRAND_MUTED};
                        text-transform:uppercase;letter-spacing:0.1em;">
                Offensive Security Platform
              </p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="padding:40px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:24px 40px;border-top:1px solid ${BRAND_BORDER};text-align:center;">
              <p style="margin:0;font-size:11px;color:${BRAND_MUTED};line-height:1.6;">
                This is an automated message from MalForge LMS. Do not reply.<br>
                If you did not request this, you can safely ignore this email.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

// ── SHARED COMPONENTS ─────────────────────────────────────────────────────────
const heading = (text) =>
  `<h1 style="margin:0 0 12px;font-size:22px;font-weight:700;color:${BRAND_TEXT};">${text}</h1>`;

const para = (text) =>
  `<p style="margin:0 0 20px;font-size:15px;color:${BRAND_MUTED};line-height:1.7;">${text}</p>`;

const ctaButton = (href, label, color = BRAND_RED) => `
  <table cellpadding="0" cellspacing="0" border="0" style="margin:28px 0;">
    <tr>
      <td style="background-color:${color};border-radius:8px;">
        <a href="${href}" target="_blank"
           style="display:inline-block;padding:14px 32px;font-size:15px;
                  font-weight:700;color:#ffffff;text-decoration:none;
                  letter-spacing:0.04em;text-transform:uppercase;">
          ${label}
        </a>
      </td>
    </tr>
  </table>`;

const tokenBox = (token) => `
  <div style="background-color:${BRAND_BG};border:1px solid ${BRAND_BORDER};
              border-radius:8px;padding:16px 20px;margin:20px 0;">
    <p style="margin:0 0 8px;font-size:11px;color:${BRAND_MUTED};
              text-transform:uppercase;letter-spacing:0.1em;">Reset Token (URL-embedded)</p>
    <code style="font-family:${BRAND_MONO};font-size:13px;
                 color:${BRAND_RED};word-break:break-all;">${token}</code>
  </div>`;

const warningBox = (text) => `
  <div style="background-color:rgba(233,69,96,0.08);border:1px solid rgba(233,69,96,0.25);
              border-radius:8px;padding:16px 20px;margin:20px 0;">
    <p style="margin:0;font-size:13px;color:${BRAND_RED};line-height:1.6;">
      ⚠ ${text}
    </p>
  </div>`;

const infoRow = (label, value) => `
  <tr>
    <td style="padding:10px 0;font-size:13px;color:${BRAND_MUTED};width:140px;
               border-bottom:1px solid ${BRAND_BORDER};">${label}</td>
    <td style="padding:10px 0;font-size:13px;color:${BRAND_TEXT};font-weight:600;
               border-bottom:1px solid ${BRAND_BORDER};">${value}</td>
  </tr>`;

// ═══════════════════════════════════════════════════════════════════════════════
// TEMPLATE: passwordResetRequest
// Sent to a user who requests a password reset.
// ═══════════════════════════════════════════════════════════════════════════════
/**
 * @param {Object} data
 * @param {string} data.username  — User's username
 * @param {string} data.resetUrl  — Full reset URL with token embedded
 * @param {string} data.ip        — Requesting IP address
 * @param {string} data.expiresIn — Human-readable expiry (e.g. "1 hour")
 */
function passwordResetRequest({ username, resetUrl, ip, expiresIn = '1 hour' }) {
  // Sanitize all user-controlled values to prevent HTML injection (AUDIT FIX-3)
  const safeUser = escapeHtml(username);
  const safeIp = escapeHtml(ip);
  const safeExpiry = escapeHtml(expiresIn);
  // resetUrl is constructed server-side from ALLOWED_ORIGINS + hex token — safe,
  // but we still escape the display copy. The href is safe because ctaButton
  // only receives server-built URLs.
  const safeUrlDisplay = escapeHtml(resetUrl);

  const body = `
    ${heading('Password Reset Request')}
    ${para(`Hello <strong style="color:${BRAND_TEXT};">${safeUser}</strong>,`)}
    ${para(`We received a request to reset the password for your MalForge LMS account.
            Click the button below to set a new password. This link will expire in
            <strong style="color:${BRAND_TEXT};">${safeExpiry}</strong>.`)}
    ${ctaButton(resetUrl, 'Reset My Password')}
    ${warningBox(`This link expires in ${safeExpiry} and can only be used once.
      If you did not request this reset, your account may be at risk.
      Consider changing your password immediately and contacting the platform administrator.`)}
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:8px;">
      ${infoRow('Requested from IP', safeIp || 'Unknown')}
      ${infoRow('Expires in', safeExpiry)}
      ${infoRow('Platform', 'MalForge LMS')}
    </table>
    <p style="margin:24px 0 0;font-size:12px;color:${BRAND_MUTED};line-height:1.6;">
      If the button above does not work, copy and paste the following URL into your browser:
    </p>
    ${tokenBox(safeUrlDisplay)}`;

  return wrapper(body);
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEMPLATE: passwordResetSuccess
// Sent to a user after their password has been successfully reset.
// ═══════════════════════════════════════════════════════════════════════════════
/**
 * @param {Object} data
 * @param {string} data.username  — User's username
 * @param {string} data.ip        — IP address from which reset was completed
 * @param {string} data.resetAt   — UTC timestamp string of the reset
 * @param {string} data.loginUrl  — Full URL to the login page
 */
function passwordResetSuccess({ username, ip, resetAt, loginUrl }) {
  // Sanitize all user-controlled values (AUDIT FIX-3)
  const safeUser = escapeHtml(username);
  const safeIp = escapeHtml(ip);
  const safeResetAt = escapeHtml(resetAt) || escapeHtml(new Date().toUTCString());

  const body = `
    ${heading('Password Successfully Reset')}
    ${para(`Hello <strong style="color:${BRAND_TEXT};">${safeUser}</strong>,`)}
    ${para(`Your MalForge LMS password was successfully reset. All active sessions have been
            invalidated for your security — you will need to log in again with your new password.`)}
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:20px 0;">
      ${infoRow('Reset completed at', safeResetAt)}
      ${infoRow('IP address', safeIp || 'Unknown')}
    </table>
    ${warningBox(`If you did NOT perform this action, your account has been compromised.
      Contact the platform administrator immediately and do not attempt to log in.`)}
    ${ctaButton(loginUrl, 'Go to Login', BRAND_GREEN)}`;

  return wrapper(body);
}

// ═══════════════════════════════════════════════════════════════════════════════
// TEMPLATE: adminActivationNotification
// Sent to admins when a new user registers and needs activation.
// (Moved here from authController.js inline HTML for centralization)
// ═══════════════════════════════════════════════════════════════════════════════
/**
 * @param {Object} data
 * @param {string} data.username    — Registrant's username
 * @param {string} data.email       — Registrant's email address
 * @param {string} data.courseId    — Course enrolled at registration
 * @param {string} data.registeredAt — UTC timestamp string
 * @param {string} data.adminUrl    — Full URL to admin dashboard
 */
function adminActivationNotification({ username, email, courseId, registeredAt, adminUrl }) {
  // Sanitize all user-controlled values (AUDIT FIX-3)
  const safeUser = escapeHtml(username);
  const safeEmail = escapeHtml(email);
  const safeCourse = escapeHtml(courseId) || 'windows';
  const safeTime = escapeHtml(registeredAt) || escapeHtml(new Date().toUTCString());

  const body = `
    ${heading('New Registration Pending Activation')}
    ${para('A new user has completed registration and is awaiting account activation.')}
    <table cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:20px 0;">
      ${infoRow('Username', safeUser)}
      ${infoRow('Email', safeEmail)}
      ${infoRow('Course', safeCourse)}
      ${infoRow('Registered at', safeTime)}
    </table>
    ${ctaButton(adminUrl, 'Open Admin Dashboard')}`;

  return wrapper(body);
}

module.exports = {
  passwordResetRequest,
  passwordResetSuccess,
  adminActivationNotification,
};
