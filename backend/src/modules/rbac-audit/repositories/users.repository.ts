import type { Prisma, PrismaClient } from "@prisma/client";
import { USER_WITH_ROLE_INCLUDE, type UserWithRoleRecord } from "./rbac-audit.types.js";

export class RbacUsersRepository {
  constructor(private readonly client: PrismaClient) {}

  async findUserByIdentifier(identifier: string): Promise<UserWithRoleRecord | null> {
    const cleaned = identifier.trim();
    return this.client.user.findFirst({
      where: {
        OR: [{ email: cleaned.toLowerCase() }, { username: cleaned }],
      },
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async findUserById(id: string): Promise<UserWithRoleRecord | null> {
    return this.client.user.findUnique({
      where: { id },
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async findUserByEmailOrUsername(
    email: string,
    username: string,
    excludeUserId?: string,
  ): Promise<{ id: string; email: string; username: string } | null> {
    return this.client.user.findFirst({
      where: {
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
        OR: [{ email: email.toLowerCase() }, { username }],
      },
      select: { id: true, email: true, username: true },
    });
  }

  async listUsers(params: {
    search?: string;
    roleId?: string;
    isActive?: boolean;
    skip: number;
    take: number;
  }): Promise<{ items: UserWithRoleRecord[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      ...(params.roleId ? { roleId: params.roleId } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      ...(params.search
        ? {
            OR: [
              { fullName: { contains: params.search } },
              { email: { contains: params.search } },
              { username: { contains: params.search } },
              { unit: { contains: params.search } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.client.$transaction([
      this.client.user.findMany({
        where,
        include: USER_WITH_ROLE_INCLUDE,
        orderBy: [{ createdAt: "asc" }],
        skip: params.skip,
        take: params.take,
      }),
      this.client.user.count({ where }),
    ]);

    return { items, total };
  }

  async createUser(data: Prisma.UserUncheckedCreateInput): Promise<UserWithRoleRecord> {
    return this.client.user.create({
      data,
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async updateUser(id: string, data: Prisma.UserUncheckedUpdateInput): Promise<UserWithRoleRecord> {
    return this.client.user.update({
      where: { id },
      data,
      include: USER_WITH_ROLE_INCLUDE,
    });
  }

  async updateLastLoginAt(id: string, at: Date): Promise<void> {
    await this.client.user.update({
      where: { id },
      data: { lastLoginAt: at },
    });
  }

  async deleteUser(id: string): Promise<void> {
    await this.client.user.delete({
      where: { id },
    });
  }
}
