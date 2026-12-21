/**
 * CORE-01: Auth & Security Core Service
 * Tanggung jawab:
 * - Autentikasi JWT (access + refresh cookie) & session guard
 * - Middleware RBAC Dinamis (31 permission keys + user overrides + Anti-Lockout)
 * - Keamanan publik: IP rate limiter, Cloudflare Turnstile, honeypot, min fill time, Idempotency-Key
 */
export const CORE_AUTH_SECURITY_NAME = "CORE-01:auth-security" as const;
