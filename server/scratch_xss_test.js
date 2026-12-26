'use strict';
// XSS test: verify username is inserted raw into email HTML
const emailTemplates = require('./utils/emailTemplates');

// Simulated attacker-controlled username (XSS payload)
const maliciousUsername = '<script>alert("XSS")</script>';
const result = emailTemplates.passwordResetRequest({
  username: maliciousUsername,
  resetUrl: 'http://localhost:3000/reset-password/abc123',
  ip: '127.0.0.1',
  expiresIn: '1 hour',
});

const containsScript = result.includes('<script>alert("XSS")</script>');
console.log('XSS payload present in email HTML (unescaped):', containsScript);
console.log('---');
// Also check resetUrl injection
const urlInjection = emailTemplates.passwordResetRequest({
  username: 'validuser',
  resetUrl: 'javascript:alert("url-xss")',
  ip: '127.0.0.1',
  expiresIn: '1 hour',
});
const urlXSS = urlInjection.includes('javascript:alert');
console.log('javascript: URL protocol in resetUrl (open redirect / XSS):', urlXSS);
