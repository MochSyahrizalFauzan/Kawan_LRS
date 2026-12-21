import {
  CreateNotificationRecipientSchema,
  ListEmailLogsQuerySchema,
  MarkNotificationsReadSchema,
  PurgeEmailLogsSchema,
  SendTestEmailSchema,
  UpdateNotificationRecipientSchema,
  UpdateSystemSettingsSchema,
  type PermissionKey,
} from "@kawan-lrs/shared";
import type { Request, Response } from "express";
import { extractClientIp, type AuthenticatedRequest } from "../../core/auth-security/index.js";
import {
  SettingsError,
  SettingsService,
  type SettingsActorContext,
} from "./settings.service.js";

function isZodErrorLike(error: unknown): error is {
  readonly name: string;
  readonly issues: readonly { readonly path: readonly (string | number)[]; readonly message: string }[];
} {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "ZodError" &&
    Array.isArray((error as { issues?: unknown }).issues)
  );
}

function getActor(req: Request): SettingsActorContext {
  const auth = (req as AuthenticatedRequest).auth;
  return {
    userId: auth?.userId ?? null,
    fullName: auth?.fullName ?? "Sistem",
    email: auth?.email ?? null,
    ipAddress: extractClientIp(req),
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  };
}

function getPermissionSet(req: Request): ReadonlySet<PermissionKey> {
  return (req as AuthenticatedRequest).auth?.permissions ?? new Set<PermissionKey>();
}

function handleError(res: Response, error: unknown): void {
  if (isZodErrorLike(error)) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: error.issues[0]?.message ?? "Input pengaturan tidak valid.",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (error instanceof SettingsError) {
    res.status(error.status).json({
      error: error.code,
      message: error.message,
    });
    return;
  }

  console.error("[MOD-07:settings] Unexpected error:", error);
  res.status(500).json({
    error: "INTERNAL_SERVER_ERROR",
    message: "Terjadi kesalahan internal pada modul pengaturan & notifikasi.",
  });
}

/**
 * MOD-07 Controller — HTTP Adapter tipis tanpa impor Prisma langsung.
 */
export class SettingsController {
  constructor(private readonly service: SettingsService = new SettingsService()) {}

  getSystemSettings = async (_req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.getSystemSettings();
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateSystemSettings = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = UpdateSystemSettingsSchema.parse(req.body);
      const data = await this.service.updateSystemSettings(
        input,
        getPermissionSet(req),
        getActor(req),
      );
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  listRecipients = async (_req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.listRecipients();
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  createRecipient = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = CreateNotificationRecipientSchema.parse(req.body);
      const created = await this.service.createRecipient(input, getActor(req));
      res.status(201).json(created);
    } catch (error) {
      handleError(res, error);
    }
  };

  updateRecipient = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const input = UpdateNotificationRecipientSchema.parse(req.body);
      const updated = await this.service.updateRecipient(id, input, getActor(req));
      res.status(200).json(updated);
    } catch (error) {
      handleError(res, error);
    }
  };

  deleteRecipient = async (req: Request, res: Response): Promise<void> => {
    try {
      const id = String(req.params.id ?? "").trim();
      const deleted = await this.service.deleteRecipient(id, getActor(req));
      res.status(200).json(deleted);
    } catch (error) {
      handleError(res, error);
    }
  };

  sendTestEmail = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = SendTestEmailSchema.parse(req.body);
      const result = await this.service.sendTestEmail(input, getActor(req));
      res.status(200).json(result);
    } catch (error) {
      handleError(res, error);
    }
  };

  listEmailLogs = async (req: Request, res: Response): Promise<void> => {
    try {
      const query = ListEmailLogsQuerySchema.parse(req.query);
      const data = await this.service.listEmailLogs(query);
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  purgeEmailLogs = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = PurgeEmailLogsSchema.parse(req.body ?? {});
      const data = await this.service.purgeEmailLogs(input, getActor(req));
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  getBellNotifications = async (req: Request, res: Response): Promise<void> => {
    try {
      const data = await this.service.getBellNotifications(getPermissionSet(req));
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };

  markBellNotificationsRead = async (req: Request, res: Response): Promise<void> => {
    try {
      const input = MarkNotificationsReadSchema.parse(req.body ?? {});
      const data = await this.service.markBellNotificationsRead(input, getPermissionSet(req));
      res.status(200).json(data);
    } catch (error) {
      handleError(res, error);
    }
  };
}
