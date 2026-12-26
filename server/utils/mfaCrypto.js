'use strict';

const crypto = require('crypto');

/**
 * MalForge LMS — MFA Secret Cryptographic Protection
 *
 * Encrypts Base32 TOTP secrets at rest in MongoDB using AES-256-GCM.
 * Protects against database breaches and dump disclosures (NIST SP 800-63B / OWASP ASVS).
 *
 * Envelope Format:
 *   enc:<12-byte IV in hex>:<16-byte AuthTag in hex>:<Ciphertext in hex>
 *
 * Backwards Compatibility:
 *   If the stored secret does not start with 'enc:', it is treated as legacy plaintext,
 *   enabling zero-downtime transparent migration.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits for GCM
const TAG_LENGTH = 16; // 128-bit authentication tag
const PREFIX = 'enc:';

function deriveKey(secret) {
  if (!secret) return null;
  return crypto.createHash('sha256').update(secret).digest();
}

function getPrimaryEncryptionKey() {
  const masterKey = process.env.MFA_SECRET_KEY || process.env.JWT_SECRET;
  if (!masterKey) {
    throw new Error('FATAL: Neither MFA_SECRET_KEY nor JWT_SECRET is configured.');
  }
  return deriveKey(masterKey);
}

function getCandidateKeys() {
  const keys = [];
  if (process.env.MFA_SECRET_KEY) {
    keys.push(deriveKey(process.env.MFA_SECRET_KEY));
  }
  if (process.env.JWT_SECRET && process.env.JWT_SECRET !== process.env.MFA_SECRET_KEY) {
    keys.push(deriveKey(process.env.JWT_SECRET));
  }
  if (keys.length === 0) {
    throw new Error('FATAL: Neither MFA_SECRET_KEY nor JWT_SECRET is configured.');
  }
  return keys;
}

/**
 * Encrypts a plaintext TOTP Base32 secret
 * @param {string} plainSecret - Base32 TOTP secret
 * @returns {string} Encrypted envelope string
 */
function encryptMfaSecret(plainSecret) {
  if (!plainSecret) return null;
  if (plainSecret.startsWith(PREFIX)) return plainSecret; // Already encrypted

  const key = getPrimaryEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });

  let encrypted = cipher.update(plainSecret, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `${PREFIX}${iv.toString('hex')}:${authTag}:${encrypted}`;
}

/**
 * Decrypts an encrypted TOTP Base32 secret
 * @param {string} storedSecret - Stored secret (encrypted envelope or legacy plaintext)
 * @returns {string} Plaintext Base32 TOTP secret
 */
function decryptMfaSecret(storedSecret) {
  if (!storedSecret) return null;
  if (!storedSecret.startsWith(PREFIX)) {
    // Legacy plaintext backward compatibility
    return storedSecret;
  }

  const parts = storedSecret.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Corrupted MFA secret envelope format');
  }

  const [ivHex, tagHex, cipherHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');

  if (iv.length !== IV_LENGTH || authTag.length !== TAG_LENGTH) {
    throw new Error('Corrupted MFA secret envelope: invalid IV or authTag length');
  }

  const keys = getCandidateKeys();
  let lastErr = null;

  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
      decipher.setAuthTag(authTag);
      let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return decrypted;
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Failed to decrypt MFA secret envelope');
}

module.exports = {
  encryptMfaSecret,
  decryptMfaSecret,
};
