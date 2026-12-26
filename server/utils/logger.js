/**
 * Structured Logger — replaces console.log/error across the app.
 *
 * Production → JSON lines (machine-parseable by log aggregators)
 * Development → pretty-printed with colours
 */
const pino = require('pino');

const isProd = process.env.NODE_ENV === 'production';

const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
  ...(isProd
    ? {
      // JSON output for production — no pretty-printing
      formatters: {
        level(label) {
          return { level: label };
        },
      },
      // Redact sensitive fields if they accidentally appear in logs
      redact: {
        paths: ['req.headers.authorization', 'password', 'token'],
        censor: '[REDACTED]',
      },
    }
    : {
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss.l',
          ignore: 'pid,hostname',
        },
      },
    }),
});

module.exports = logger;
