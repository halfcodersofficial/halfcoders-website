import { timingSafeEqual } from "crypto";
import { NextFunction, Request, Response, Router } from "express";
import status from "http-status";
import z from "zod";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { MAX_CU_CHOICES } from "../../lib/neon";
import { clearPublicCache } from "../../lib/publicCache";
import { Role } from "../../lib/roles";
import { checkAuth } from "../../middleware/checkAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { catchAsync } from "../../shared/catchAsync";
import { sendResponse } from "../../shared/sendResponse";
import { BACKUP_TRIGGERS, SystemService } from "./system.service";

const router = Router();

const ADMINS = [Role.ADMIN, Role.SUPER_ADMIN] as const;

const computeZodSchema = z.object({
    maxCu: z.number().refine((value) => (MAX_CU_CHOICES as readonly number[]).includes(value), {
        message: `Choose one of ${MAX_CU_CHOICES.join(", ")} CU.`,
    }),
});

const backupReportZodSchema = z.object({
    ok: z.boolean(),
    error: z.string().max(1000).nullish(),
    file: z.string().max(255).nullish(),
    sizeBytes: z.number().int().nonnegative().nullish(),
    tables: z.number().int().nonnegative().nullish(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/).nullish(),
    startedAt: z.iso.datetime({ offset: true }),
    finishedAt: z.iso.datetime({ offset: true }),
    trigger: z.enum(BACKUP_TRIGGERS),
    folder: z.string().max(500).nullish(),
    host: z.string().max(255).nullish(),
});

/** The backup PC's own credential: `Authorization: Bearer <BACKUP_AGENT_TOKEN>`. */
const backupAgentAuth = (req: Request, _res: Response, next: NextFunction) => {
    const expected = envVars.BACKUP_AGENT_TOKEN;
    if (!expected) return next(new AppError(status.NOT_FOUND, "The backup agent isn't set up on this server (BACKUP_AGENT_TOKEN)."));
    const given = Buffer.from(req.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "");
    const wanted = Buffer.from(expected);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
        return next(new AppError(status.UNAUTHORIZED, "Wrong backup agent token."));
    }
    next();
};

const short = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null);

const overview = catchAsync(async (_req, res) => {
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "System status", data: await SystemService.overview() });
});

const setCompute = catchAsync(async (req, res) => {
    const data = await SystemService.setComputeMax(req.body.maxCu);
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: `The database can now grow to ${data.maxCu} CU.`, data });
});

const clearCache = catchAsync(async (_req, res) => {
    const cleared = clearPublicCache();
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "Cache cleared", data: { cleared } });
});

const requestBackup = catchAsync(async (req, res) => {
    const data = SystemService.requestBackup(req.user?.name || req.user?.email || "An admin");
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "Backup requested", data });
});

const cancelBackupRequest = catchAsync(async (_req, res) => {
    SystemService.cancelBackupRequest();
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "Backup request cancelled", data: null });
});

const agentCheckIn = catchAsync(async (req, res) => {
    const data = SystemService.agentCheckIn({
        host: short(req.query.host, 255),
        folder: short(req.query.folder, 500),
        pgDump: short(req.query.pgDump, 100),
    });
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "Checked in", data });
});

const agentReport = catchAsync(async (req, res) => {
    const body = req.body as z.infer<typeof backupReportZodSchema>;
    await SystemService.recordBackup({
        ok: body.ok,
        error: body.error ?? null,
        file: body.file ?? null,
        sizeBytes: body.sizeBytes ?? null,
        tables: body.tables ?? null,
        sha256: body.sha256 ?? null,
        startedAt: body.startedAt,
        finishedAt: body.finishedAt,
        trigger: body.trigger,
        folder: body.folder ?? null,
        host: body.host ?? null,
    });
    sendResponse(res, { httpStatusCode: status.OK, success: true, message: "Backup recorded", data: null });
});

router.get("/", checkAuth(...ADMINS), overview);
// Bigger is quicker but spends the month's hours faster — the owner's call.
router.patch("/compute", checkAuth(Role.SUPER_ADMIN), validateRequest(computeZodSchema), setCompute);
router.post("/cache/clear", checkAuth(...ADMINS), clearCache);
router.post("/backups/request", checkAuth(...ADMINS), requestBackup);
router.delete("/backups/request", checkAuth(...ADMINS), cancelBackupRequest);

// The backup PC (server/scripts/backup-agent). The check-in reads no database,
// so the PC asking every couple of minutes never wakes it.
router.get("/backup-agent", backupAgentAuth, agentCheckIn);
router.post("/backup-agent/report", backupAgentAuth, validateRequest(backupReportZodSchema), agentReport);

export const SystemRoutes = router;
