const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

const handleCastErrorDB = err => {
  const message = `Invalid ${err.path}: ${err.value}.`;
  return new AppError(message, 400);
};

const handleDuplicateFieldsDB = err => {
  let field = 'Field';
  if (err.keyValue && typeof err.keyValue === 'object') {
    const keys = Object.keys(err.keyValue);
    if (keys.length > 0) {
      field = keys[0];
    }
  } else if (err.message) {
    const match = err.message.match(/index:\s+([^\s]+)/);
    if (match) {
      field = match[1].replace(/_\d+$/, '');
    }
  }
  const formattedField = field.charAt(0).toUpperCase() + field.slice(1);
  const message = `${formattedField} already exists. Please use another value!`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = err => {
  const errors = Object.values(err.errors).map(el => el.message);
  const message = `Invalid input data. ${errors.join('. ')}`;
  return new AppError(message, 400);
};

const handleJWTError = () => new AppError('Invalid token. Please log in again!', 401);

const handleJWTExpiredError = () => new AppError('Your token has expired! Please log in again.', 401);

const sendErrorDev = (err, req, res) => {
  // MED-03 fix: Log full stack trace and error server-side for debugging,
  // but NEVER return the stack trace or raw internal error object to the HTTP client.
  logger.error(
    { err, stack: err.stack, reqId: req && req.id },
    `[Dev Error] ${err.statusCode} - ${err.message}`
  );

  return res.status(err.statusCode).json({
    status: err.status,
    message: err.message,
    ...(err.code ? { code: err.code } : {})
  });
};

const sendErrorProd = (err, req, res) => {
  // A) Operational, trusted error: send message to client
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
      ...(err.code ? { code: err.code } : {})
    });
  }
  // B) Programming or other unknown error: don't leak error details
  // 1) Log error
  logger.error({ err, reqId: req && req.id }, 'ERROR 💥');
  // 2) Send generic message
  return res.status(500).json({
    status: 'error',
    message: 'Something went very wrong!'
  });
};

module.exports = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';

  let error = { ...err, name: err.name, message: err.message, stack: err.stack };

  if (error.name === 'CastError') error = handleCastErrorDB(error);
  if (error.code === 11000) error = handleDuplicateFieldsDB(error);
  if (error.name === 'ValidationError') error = handleValidationErrorDB(error);
  if (error.name === 'JsonWebTokenError') error = handleJWTError();
  if (error.name === 'TokenExpiredError') error = handleJWTExpiredError();

  if (process.env.NODE_ENV === 'development') {
    sendErrorDev(error, req, res);
  } else {
    sendErrorProd(error, req, res);
  }
};
