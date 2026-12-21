/**
 * CORE-01: Auth & Security Core Service
 * - Password hashing (`scrypt`) & SHA-256 helpers
 * - JWT Access Token + Refresh Token rotation (HttpOnly Secure Cookie, family reuse detection)
 * - RBAC Evaluator (`resolveUserPermissions`, `requireAuth`, `requirePermission`, `assertNotLastSuperAdmin`)
 * - Keamanan endpoint publik (IP rate limiter, Turnstile, honeypot, min fill time, Idempotency-Key)
 * - Audit Trail append-only writer (`writeAuditLog`) berstempel WIB
 */
export const CORE_AUTH_SECURITY_NAME = "CORE-01:auth-security" as const;

export * from "./password.js";
export * from "./tokens.js";
export * from "./rbac.js";
export * from "./public-security.js";
export * from "./audit.js";
