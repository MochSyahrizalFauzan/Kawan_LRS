import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;

/**
 * Menghasilkan hash password aman menggunakan Node.js built-in `scrypt`
 * (tanpa native addon, 100% konsisten dengan `backend/prisma/seed.ts`).
 * Format: `scrypt$<saltHex>$<derivedKeyHex>`.
 */
export function hashPassword(plainPassword: string): string {
  const saltHex = randomBytes(16).toString("hex");
  const derivedHex = scryptSync(plainPassword, saltHex, SCRYPT_KEYLEN, SCRYPT_OPTIONS).toString("hex");
  return `scrypt$${saltHex}$${derivedHex}`;
}

/**
 * Memverifikasi password plaintext terhadap hash `scrypt$<saltHex>$<derivedKeyHex>`
 * secara constant-time (`timingSafeEqual`).
 */
export function verifyPassword(plainPassword: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) {
    return false;
  }

  const actualBuf = scryptSync(plainPassword, saltHex, SCRYPT_KEYLEN, SCRYPT_OPTIONS);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Menghasilkan digest SHA-256 hex (64 karakter) untuk penyimpanan aman token / IP hash.
 */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Menghasilkan token acak kriptografis URL-safe (48 byte -> 64 karakter base64url).
 */
export function generateOpaqueToken(byteLength = 48): string {
  return randomBytes(byteLength).toString("base64url");
}
