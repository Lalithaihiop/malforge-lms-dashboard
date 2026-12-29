const nodemailer = require('nodemailer');
const logger = require('./logger');

let transporter = null;

async function initMailer() {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    // Production / Configured SMTP
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: parseInt(SMTP_PORT || '587', 10),
      secure: parseInt(SMTP_PORT || '587', 10) === 465, // true for 465, false for other ports
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
    logger.info('📧 Mailer initialized with SMTP configuration.');
  } else if (process.env.NODE_ENV === 'production') {
    // Never send production reset links through a test account.
    throw new Error('Email delivery is disabled until SMTP is configured.');
  } else {
    // Development / Fallback using Ethereal or Mock
    try {
      const testAccount = await nodemailer.createTestAccount();
      transporter = nodemailer.createTransport({
        host: 'smtp.ethereal.email',
        port: 587,
        secure: false,
        connectionTimeout: 3000,
        greetingTimeout: 3000,
        socketTimeout: 5000,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
      logger.info(`📧 Mailer initialized with Ethereal email: ${testAccount.user}`);
    } catch (e) {
      logger.warn({ err: e.message }, '⚠️ Ethereal test account unavailable; using console mail logger');
      transporter = {
        sendMail: async (opts) => {
          logger.info({ to: opts.to, subject: opts.subject }, '📧 [Simulated Email] Sent');
          return { messageId: `mock-${Date.now()}` };
        },
      };
    }
  }

  return transporter;
}

/**
 * Send an email
 * @param {Object} options 
 * @param {string} options.to
 * @param {string} options.subject
 * @param {string} options.html
 */
async function sendMail({ to, subject, html }) {
  try {
    const t = await initMailer();
    const info = await t.sendMail({
      from: process.env.MAIL_FROM || '"MalForge LMS" <no-reply@malforge.io>',
      to,
      subject,
      html,
    });

    logger.info(`✉️ Message sent: ${info.messageId}`);

    // If using ethereal, log the preview URL
    if (!process.env.SMTP_HOST) {
      logger.info(`🔗 Preview URL: ${nodemailer.getTestMessageUrl(info)}`);
    }

    return info;
  } catch (err) {
    logger.error({ err: err.message }, '❌ Failed to send email');
    throw err;
  }
}

module.exports = { sendMail };
