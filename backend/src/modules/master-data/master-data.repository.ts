import type { Prisma, PrismaClient, ProjectStatus } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";

export interface ProjectRepositoryListParams {
  readonly search?: string;
  readonly status?: ProjectStatus;
  readonly activeOnly?: boolean;
  readonly page: number;
  readonly pageSize: number;
}

export interface PersonnelRepositoryListParams {
  readonly search?: string;
  readonly isActive?: boolean;
  readonly activeOnly?: boolean;
  readonly page: number;
  readonly pageSize: number;
}

/**
 * MOD-06 Repository — Master Proyek dan Personel Pendamping.
 * Satu-satunya lapisan di MOD-06 yang mengakses Prisma ORM (`projects`, `personnel`).
 */
export class MasterDataRepository {
  readonly moduleCode = "MOD-06";

  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  // ===========================================================================
  // PROJECTS
  // ===========================================================================

  async listProjects(params: ProjectRepositoryListParams) {
    const now = new Date();
    const where: Prisma.ProjectWhereInput = {};

    if (params.activeOnly) {
      where.status = "ACTIVE";
    } else if (params.status) {
      where.status = params.status;
    }

    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { code: { contains: q } },
        { name: { contains: q } },
        { clientName: { contains: q } },
        { contractNumber: { contains: q } },
      ];
    }

    const skip = (params.page - 1) * params.pageSize;

    const [total, items] = await Promise.all([
      this.db.project.count({ where }),
      this.db.project.findMany({
        where,
        orderBy: [{ status: "asc" }, { updatedAt: "desc" }, { name: "asc" }],
        skip,
        take: params.pageSize,
        include: {
          _count: {
            select: {
              surveyResponses: true,
              complaints: true,
            },
          },
          qrLinks: {
            where: {
              revokedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            },
            select: { id: true },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async findProjectById(id: string) {
    const now = new Date();
    return this.db.project.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            surveyResponses: true,
            complaints: true,
          },
        },
        qrLinks: {
          where: {
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          select: { id: true },
        },
      },
    });
  }

  async findProjectByCode(code: string) {
    return this.db.project.findUnique({
      where: { code },
    });
  }

  async createProject(data: Prisma.ProjectCreateInput) {
    const now = new Date();
    return this.db.project.create({
      data,
      include: {
        _count: {
          select: {
            surveyResponses: true,
            complaints: true,
          },
        },
        qrLinks: {
          where: {
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          select: { id: true },
        },
      },
    });
  }

  async updateProject(id: string, data: Prisma.ProjectUpdateInput) {
    const now = new Date();
    return this.db.project.update({
      where: { id },
      data,
      include: {
        _count: {
          select: {
            surveyResponses: true,
            complaints: true,
          },
        },
        qrLinks: {
          where: {
            revokedAt: null,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          select: { id: true },
        },
      },
    });
  }

  async getProjectDependencyCounts(id: string): Promise<{ surveyCount: number; complaintCount: number }> {
    const [surveyCount, complaintCount] = await Promise.all([
      this.db.surveyResponse.count({ where: { projectId: id } }),
      this.db.complaint.count({ where: { projectId: id } }),
    ]);
    return { surveyCount, complaintCount };
  }

  async deleteProject(id: string) {
    return this.db.project.delete({ where: { id } });
  }

  // ===========================================================================
  // PERSONNEL
  // ===========================================================================

  async listPersonnel(params: PersonnelRepositoryListParams) {
    const where: Prisma.PersonnelWhereInput = {};

    if (params.activeOnly) {
      where.isActive = true;
    } else if (params.isActive !== undefined) {
      where.isActive = params.isActive;
    }

    if (params.search && params.search.trim().length > 0) {
      const q = params.search.trim();
      where.OR = [
        { employeeCode: { contains: q } },
        { name: { contains: q } },
        { division: { contains: q } },
        { email: { contains: q } },
        { whatsapp: { contains: q } },
      ];
    }

    const skip = (params.page - 1) * params.pageSize;

    const [total, items] = await Promise.all([
      this.db.personnel.count({ where }),
      this.db.personnel.findMany({
        where,
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        skip,
        take: params.pageSize,
        include: {
          _count: {
            select: {
              surveyResponses: true,
              qrLinks: true,
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async findPersonnelById(id: string) {
    return this.db.personnel.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            surveyResponses: true,
            qrLinks: true,
          },
        },
      },
    });
  }

  async findPersonnelByEmployeeCode(employeeCode: string) {
    return this.db.personnel.findUnique({ where: { employeeCode } });
  }

  async findPersonnelByEmail(email: string) {
    return this.db.personnel.findUnique({ where: { email } });
  }

  async createPersonnel(data: Prisma.PersonnelCreateInput) {
    return this.db.personnel.create({
      data,
      include: {
        _count: {
          select: {
            surveyResponses: true,
            qrLinks: true,
          },
        },
      },
    });
  }

  async updatePersonnel(id: string, data: Prisma.PersonnelUpdateInput) {
    return this.db.personnel.update({
      where: { id },
      data,
      include: {
        _count: {
          select: {
            surveyResponses: true,
            qrLinks: true,
          },
        },
      },
    });
  }

  async deletePersonnel(id: string) {
    return this.db.personnel.delete({ where: { id } });
  }
}
