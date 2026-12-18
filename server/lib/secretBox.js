/**
 * Encrypts small secrets (user-supplied API keys) before they ever touch
 * disk. See server/lib/userKeys.js for what uses this.
 *
 * AES-256-GCM with a fresh random 12-byte IV per encryption call and a 16-byte
 * auth tag so tampering is detectable. Key derivation uses scryptSync with a
 * bounded in-memory cache keyed by (secretHash, saltHex) so repeated decrypts
 * of the same stored keys on every chat request do NOT block the Node event
 * loop (~100ms+ per key without caching).
 */

const crypto = require("crypto");

const KEY_CACHE_MAX = 256;
const _keyCache = new Map();

function isConfigured() {
  return !!process.env.KEY_ENCRYPTION_SECRET;
}

function secretFingerprint(secret) {
  return crypto.createHash("sha256").update(secret).digest("hex").slice(0, 16);
}

function deriveKey(salt) {
  const secret = process.env.KEY_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error(
      "KEY_ENCRYPTION_SECRET belum diset di .env — wajib supaya API key pengguna bisa dienkripsi sebelum disimpan. Isi dengan string acak panjang (mis. hasil `openssl rand -hex 32`)."
    );
  }
  const cacheKey = `${secretFingerprint(secret)}:${salt.toString("hex")}`;
  const cached = _keyCache.get(cacheKey);
  if (cached) return cached;

  const key = crypto.scryptSync(secret, salt, 32);
  if (_keyCache.size >= KEY_CACHE_MAX) {
    const oldest = _keyCache.keys().next().value;
    _keyCache.delete(oldest);
  }
  _keyCache.set(cacheKey, key);
  return key;
}

/** Returns a single opaque base64 string bundling salt+iv+tag+ciphertext —
 * safe to write straight to a JSON file. */
function encrypt(plaintext) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), "utf-8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, tag, ciphertext]).toString("base64");
}

function decrypt(blob) {
  if (!blob || typeof blob !== "string") {
    throw new Error("Invalid encrypted blob");
  }
  const buf = Buffer.from(blob, "base64");
  if (buf.length < 44) {
    throw new Error("Encrypted payload truncated");
  }
  const salt = buf.subarray(0, 16);
  const iv = buf.subarray(16, 28);
  const tag = buf.subarray(28, 44);
  const ciphertext = buf.subarray(44);
  const key = deriveKey(salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf-8");
}

module.exports = { isConfigured, encrypt, decrypt };
