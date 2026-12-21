import {
  resolveEffectivePermissions,
  type PermissionKey,
  type PermissionOverrides,
} from "@kawan-lrs/shared";

export interface SessionPermissionContext {
  rolePermissions: readonly PermissionKey[];
  overrides?: PermissionOverrides;
}

/**
 * Helper pengecekan izin untuk guard menu & tombol Portal Admin (/admin/(protected)/**).
 * Selalu menggunakan aturan efektif & Audit Hard-Lock dari @kawan-lrs/shared.
 */
export function hasPermission(
  context: SessionPermissionContext | null | undefined,
  required: PermissionKey,
): boolean {
  if (!context) return false;
  const effective = resolveEffectivePermissions(context.rolePermissions, context.overrides);
  return effective.has(required);
}

export function hasAnyPermission(
  context: SessionPermissionContext | null | undefined,
  requiredAny: readonly PermissionKey[],
): boolean {
  if (!context) return false;
  const effective = resolveEffectivePermissions(context.rolePermissions, context.overrides);
  return requiredAny.some((permission) => effective.has(permission));
}
