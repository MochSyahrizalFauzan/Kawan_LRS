import type { Prisma } from "@prisma/client";

export const USER_WITH_ROLE_INCLUDE = {
  role: true,
  _count: {
    select: {
      permissionOverrides: true,
    },
  },
} as const;

export type UserWithRoleRecord = Prisma.UserGetPayload<{
  include: typeof USER_WITH_ROLE_INCLUDE;
}>;

export const ROLE_WITH_PERMISSIONS_INCLUDE = {
  rolePermissions: {
    include: {
      permission: true,
    },
  },
  _count: {
    select: {
      users: true,
    },
  },
} as const;

export type RoleWithPermissionsRecord = Prisma.RoleGetPayload<{
  include: typeof ROLE_WITH_PERMISSIONS_INCLUDE;
}>;
