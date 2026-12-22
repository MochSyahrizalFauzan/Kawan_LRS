import type {
  CreatePersonnelInput,
  CreateProjectInput,
  ListPersonnelQuery,
  ListProjectsQuery,
  UpdatePersonnelInput,
  UpdateProjectInput,
} from "@kawan-lrs/shared";
import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../../core/prisma.js";
import { MasterDataError, type MasterDataActorContext } from "./master-data-helpers.js";
import { MasterDataRepository } from "./master-data.repository.js";
import { PersonnelService } from "./personnel.service.js";
import { ProjectsService } from "./projects.service.js";

export { MasterDataError, type MasterDataActorContext };

/**
 * MOD-06 Service Facade — Master Proyek dan Personel Pendamping.
 * Mempertahankan kontrak publik & batas Modular Monolith bagi modul lain (`MOD-01`, `MOD-03`, `MOD-04`, `MOD-05`).
 */
export class MasterDataService {
  private readonly projects: ProjectsService;
  private readonly personnel: PersonnelService;

  constructor(
    private readonly repository: MasterDataRepository = new MasterDataRepository(),
    db: PrismaClient = defaultPrisma,
  ) {
    this.projects = new ProjectsService(repository, db);
    this.personnel = new PersonnelService(repository, db);
  }

  getModuleMetadata(): { moduleCode: string; status: "active" } {
    return { moduleCode: this.repository.moduleCode, status: "active" };
  }

  getProjectById(id: string) {
    return this.projects.getProjectById(id);
  }

  getPersonnelById(id: string) {
    return this.personnel.getPersonnelById(id);
  }

  listActiveProjectsForPublic() {
    return this.projects.listActiveProjectsForPublic();
  }

  listProjects(query: ListProjectsQuery) {
    return this.projects.listProjects(query);
  }

  createProject(input: CreateProjectInput, actor: MasterDataActorContext) {
    return this.projects.createProject(input, actor);
  }

  updateProject(id: string, input: UpdateProjectInput, actor: MasterDataActorContext) {
    return this.projects.updateProject(id, input, actor);
  }

  deleteProject(id: string, actor: MasterDataActorContext) {
    return this.projects.deleteProject(id, actor);
  }

  listPersonnel(query: ListPersonnelQuery) {
    return this.personnel.listPersonnel(query);
  }

  createPersonnel(input: CreatePersonnelInput, actor: MasterDataActorContext) {
    return this.personnel.createPersonnel(input, actor);
  }

  updatePersonnel(id: string, input: UpdatePersonnelInput, actor: MasterDataActorContext) {
    return this.personnel.updatePersonnel(id, input, actor);
  }

  deletePersonnel(id: string, actor: MasterDataActorContext) {
    return this.personnel.deletePersonnel(id, actor);
  }
}
