import crypto from "node:crypto";

const KEY_CACHE_MAX = 256;
const keyCache = new Map<string, Buffer>();

export function isEncryptionConfigured(): boolean {
  return !!process.env.KEY_ENCRYPTION_SECRET;
}

function secretFingerprint(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex").slice(0, 16);
}

function deriveKey(salt: Buffer): Buffer {
  const secret = process.env.KEY_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error(
      "KEY_ENCRYPTION_SECRET belum diset di .env — wajib untuk mengenkripsi API key pengguna."
    );
  }
  const cacheKey = `${secretFingerprint(secret)}:${salt.toString("hex")}`;
  const cached = keyCache.get(cacheKey);
  if (cached) return cached;

  const key = crypto.scryptSync(secret, salt, 32);
  if (keyCache.size >= KEY_CACHE_MAX) {
    const oldest = keyCache.keys().next().value;
    if (oldest) keyCache.delete(oldest);
  }
  keyCache.set(cacheKey, key);
  return key;
}

export function encryptSecret(plaintext: string): string {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, tag, ciphertext]).toString("base64");
}

export function decryptSecret(blob: string): string {
  if (!blob) throw new Error("Empty encrypted blob");
  const buf = Buffer.from(blob, "base64");
  if (buf.length < 44) throw new Error("Truncated encrypted payload");
  const salt = buf.subarray(0, 16);
  const iv = buf.subarray(16, 28);
  const tag = buf.subarray(28, 44);
  const ciphertext = buf.subarray(44);
  const key = deriveKey(salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
