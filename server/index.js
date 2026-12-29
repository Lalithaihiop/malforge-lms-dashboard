require('dotenv').config({ path: require('node:path').join(__dirname, '.env') });
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const MongoStore = require('rate-limit-mongo');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const path = require('path');
const crypto = require('crypto');
const logger = require('./utils/logger');

const authRoutes = require('./routes/auth');
const cardRoutes = require('./routes/cards');
const repoRoutes = require('./routes/repos');
const adminRoutes = require('./routes/admin');
const profileRoutes = require('./routes/profile');
const courseRoutes = require('./routes/courses');
const quizRoutes = require('./routes/quizzes');
const notificationRoutes = require('./routes/notifications');
const certificateRoutes = require('./routes/certificates');
const supportRoutes = require('./routes/support');

const app = express();
const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const isProd = NODE_ENV === 'production';
const onVercel = process.env.VERCEL === '1';
let server;

// ═══════════════════════════════════════════════════════════
// CRITICAL-01 — PRODUCTION STARTUP GUARDS
// Crash early with clear messages if config is insecure.
// ═══════════════════════════════════════════════════════════

if (isProd) {
  const secret = process.env.JWT_SECRET || '';
  if (secret.length < 64 || secret.includes('change_in_production')) {
    logger.fatal(
      'FATAL: JWT_SECRET is insecure. Must be 64+ random chars. Generate with: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
    );
    process.exit(1);
  }

  if (!process.env.MONGO_URI || process.env.MONGO_URI.includes('127.0.0.1')) {
    logger.fatal('FATAL: MONGO_URI points to localhost in production. Use a remote MongoDB URI.');
    process.exit(1);
  }

  if (!process.env.ALLOWED_ORIGINS) {
    logger.fatal('FATAL: ALLOWED_ORIGINS must be set in production (comma-separated domains).');
    process.exit(1);
  }

  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    logger.warn('SMTP is incomplete. Email delivery is disabled.');
  }

  if (!process.env.MFA_SECRET_KEY) {
    logger.warn('SECURITY WARNING: MFA_SECRET_KEY is not configured; falling back to derivation from JWT_SECRET. For defense-in-depth key segregation, configure a dedicated MFA_SECRET_KEY.');
  }
} else {
  // MED-01: Development check — warn if default/weak JWT_SECRET is used in development
  const secret = process.env.JWT_SECRET || '';
  if (!secret || secret.length < 32 || secret.includes('change_in_production') || secret.includes('dev_secret')) {
    logger.warn(
      'SECURITY WARNING: JWT_SECRET is using a default or insecure value. Generate a strong secret with: node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"'
    );
  }
}

// ═══════════════════════════════════════════════════════════
// HIGH-07 — REQUEST ID MIDDLEWARE
// Attaches a unique ID to every request for log correlation.
// ═══════════════════════════════════════════════════════════

app.use((req, _res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  next();
});

// ═══════════════════════════════════════════════════════════
// SECURITY MIDDLEWARE
// ═══════════════════════════════════════════════════════════

// HTTP security headers (XSS, clickjacking, MIME-sniff, etc.)
app.use(
  helmet({
    contentSecurityPolicy: isProd
      ? {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      }
      : false, // Disable in dev for hot-reload compatibility
    crossOriginEmbedderPolicy: false,
  })
);

// CORS — tight in production, open in dev
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map((s) => s.trim().replace(/\/+$/, ''))
  : [`http://localhost:${PORT}`, 'http://localhost:3000'];

app.use(
  cors({
    origin: isProd
      ? (origin, cb) => {
        // Allow same-origin (no origin header) and whitelisted origins
        if (!origin || ALLOWED_ORIGINS.includes(origin)) cb(null, true);
        else cb(new Error('CORS: Origin not allowed'));
      }
      : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  })
);

// ── HIGH-10 — RATE LIMITING WITH SHARED STORE ──────────────
// Uses MongoDB-backed store so limits are shared across PM2 cluster workers.

if (onVercel) {
  let connecting;
  app.use('/api', async (_req, res, next) => {
    try {
      if (mongoose.connection.readyState !== 1) {
        connecting ??= mongoose.connect(process.env.MONGO_URI, MONGO_OPTIONS)
          .finally(() => { connecting = undefined; });
        await connecting;
      }
    } catch (err) {
      // Driver messages can include connection details. Record only failure codes.
      const failures = [];
      for (const node of err.reason?.servers?.values?.() ?? []) {
        const failure = node.error;
        failures.push({
          state: node.type,
          name: failure?.name,
          code: failure?.code,
          cause: failure?.cause?.code,
          tlsAlert: failure?.cause?.reason?.match(/alert number \d+/i)?.[0],
        });
      }
      logger.error({ name: err.name, code: err.code, failures }, 'MongoDB connection failed');
      return res.status(503).json({ message: 'Database unavailable. Please retry shortly.' });
    }
    next();
  });
}

const rateLimitStore = isProd
  ? new MongoStore({
    uri: process.env.MONGO_URI,
    collectionName: 'rateLimits',
    expireTimeMs: 15 * 60 * 1000,
  })
  : undefined; // In-memory is fine for dev

// Global rate limit — 200 requests per 15 min per IP
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    store: rateLimitStore,
    message: { message: 'Too many requests. Please try again later.' },
  })
);

// Auth-specific rate limit — 15 login attempts per 15 min
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  store: isProd
    ? new MongoStore({
      uri: process.env.MONGO_URI,
      collectionName: 'rateLimitsAuth',
      expireTimeMs: 15 * 60 * 1000,
    })
    : undefined,
  message: { message: 'Too many login attempts. Please try again later.' },
});

// ═══════════════════════════════════════════════════════════
// BODY & DATA PARSING
// ═══════════════════════════════════════════════════════════

app.use(express.json({ limit: '10mb' }));        // Cap body size
app.use(express.urlencoded({ extended: false })); // URL-encoded form data
app.use(cookieParser());                          // Parse secure HTTP cookies
app.use(mongoSanitize());                         // Strip $ and . from body/params
app.use(hpp());                                   // Prevent HTTP parameter pollution
app.use(compression());                           // Gzip responses

// ═══════════════════════════════════════════════════════════
// LOGGING — pino-http for structured request logging
// ═══════════════════════════════════════════════════════════

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      reqId: req.id,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      ip: req.ip,
    };
    if (res.statusCode >= 400) {
      logger.warn(logData, 'request completed with error');
    } else {
      logger.info(logData, 'request completed');
    }
  });
  next();
});

// ═══════════════════════════════════════════════════════════
// TRUST PROXY (for rate-limiter behind reverse proxy)
// ═══════════════════════════════════════════════════════════

if (isProd) app.set('trust proxy', 1);

// ═══════════════════════════════════════════════════════════
// API ROUTES
// ═══════════════════════════════════════════════════════════

app.use('/api/auth', authRoutes);
app.use('/api/cards', cardRoutes);
app.use('/api/repos', repoRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/quizzes', quizRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/certificates', certificateRoutes);
app.use('/api/support', supportRoutes);

// ── MEDIUM-06 — DEEP HEALTH CHECK ──────────────────────────
// Returns 503 if MongoDB is disconnected so load balancers
// stop routing traffic to broken instances.
app.get('/api/health', (_req, res) => {
  const mongoState = mongoose.connection.readyState;
  // 0=disconnected, 1=connected, 2=connecting, 3=disconnecting
  const isHealthy = mongoState === 1;
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'ok' : 'degraded',
    environment: NODE_ENV,
    mongo: isHealthy ? 'connected' : 'disconnected',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// ═══════════════════════════════════════════════════════════
// SERVE FRONTEND IN PRODUCTION
// ═══════════════════════════════════════════════════════════

if (isProd && !onVercel) {
  const clientDist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(clientDist));

  // HIGH-02 — Only catch non-API routes for SPA fallback
  // API 404s will correctly fall through to the 404 handler below.
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// ═══════════════════════════════════════════════════════════
// ERROR HANDLING
// ═══════════════════════════════════════════════════════════

const AppError = require('./utils/AppError');
const globalErrorHandler = require('./middleware/errorHandler');

// 404 handler for unknown API routes
app.all('/api/*', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
});

// Global error handler
app.use(globalErrorHandler);

// ═══════════════════════════════════════════════════════════
// DATABASE & SERVER START
// ═══════════════════════════════════════════════════════════

const MONGO_OPTIONS = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
};

// Set strictQuery globally to prevent unknown field injection
mongoose.set('strictQuery', true);

const { syncExistingUsersProfiles } = require('./utils/profileProvisioning');

module.exports = app;

if (!onVercel) {
  mongoose
    .connect(process.env.MONGO_URI, MONGO_OPTIONS)
    .then(async () => {
      logger.info(`✅ MongoDB connected [${NODE_ENV}]`);
      await syncExistingUsersProfiles();
      const { ensureAllModuleQuizzes } = require('./utils/quizSeeder');
      await ensureAllModuleQuizzes();
      server = app.listen(PORT, () =>
        logger.info(`🚀 Server running on http://localhost:${PORT} [${NODE_ENV}]`)
      );
      if (process.env.REPO_VIDEO_STORAGE === 'oci') server.requestTimeout = 2 * 60 * 60 * 1000;
    })
    .catch((err) => {
      logger.fatal({ err: err.message }, '❌ MongoDB connection failed');
      process.exit(1);
    });

  // ═══════════════════════════════════════════════════════════
  // GRACEFUL SHUTDOWN
  // ═══════════════════════════════════════════════════════════

  const shutdown = async (signal) => {
    logger.info(`⚡ ${signal} received — shutting down gracefully…`);
    if (server) {
      server.close(() => {
        logger.info('🔄 HTTP server closed');
      });
    }
    await mongoose.connection.close();
    logger.info('🔄 MongoDB connection closed');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Catch unhandled errors so the process doesn't crash silently
  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'UNHANDLED REJECTION');
    if (server) server.close(() => process.exit(1));
  });

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'UNCAUGHT EXCEPTION');
    if (server) server.close(() => process.exit(1));
  });
}
