import status from "http-status";
import { envVars } from "../../config/env";
import AppError from "../../errorHelpers/AppError";
import { FREE_PLAN, MAX_CU_CHOICES, neon, neonConfigured } from "../../lib/neon";
import { usageOf, WARN_AT_PERCENT, warningsSent } from "../../lib/neonUsage";
import { PUBLIC_CACHE_MAX_AGE_MS, publicCacheSize } from "../../lib/publicCache";
import { nextTickAt } from "../../lib/scheduler";
import { logger } from "../../utils/logger";
import { getSetting, setSetting } from "../../utils/platformSettings";

/**
 * The admin's "Database & backups" page: how much of the month's database
 * allowance is left and how long it lasts (Neon's API), the compute's size,
 * the early-warning emails, the public cache, the scheduler — and the
 * backups, which the office PC makes (server/scripts/backup-agent).
 *
 * The PC can't be reached from here, so it checks in every couple of minutes
 * (`agentCheckIn`, no database involved) and is told then whether someone
 * pressed "Back up now"; after each backup it reports the result
 * (`recordBackup`), which is kept for this page.
 */

/** The last backups the PC reported, newest first. */
const BACKUP_LOG_KEY = "ops.backups";
const KEEP_RECORDS = 60;

export const BACKUP_TRIGGERS = ["daily", "requested", "manual"] as const;

export interface BackupRecord {
    ok: boolean;
    error: string | null;
    file: string | null;
    sizeBytes: number | null;
    tables: number | null;
    sha256: string | null;
    startedAt: string;
    finishedAt: string;
    /** `daily`: a day since the last one; `requested`: "Back up now"; `manual`: run by hand on the PC. */
    trigger: (typeof BACKUP_TRIGGERS)[number];
    folder: string | null;
    host: string | null;
}

/**
 * What the PC said when it last checked in, and a pending "Back up now". In
 * memory: a restart forgets them until the PC's next check-in (a couple of
 * minutes) — and a pending request with them, so it's pressed again.
 */
let agent: { seenAt: string; host: string | null; folder: string | null; pgDump: string | null } | null = null;
let backupRequest: { requestedAt: string; by: string } | null = null;
const serverStartedAt = new Date().toISOString();

const neonOverview = async () => {
    if (!neonConfigured()) return { configured: false, error: null, data: null };
    try {
        const [project, endpoints, branches] = await Promise.all([neon.project(), neon.endpoints(), neon.branches()]);
        const endpoint = endpoints.find((entry) => entry.type === "read_write") ?? endpoints[0] ?? null;
        const branch = branches.find((entry) => entry.default) ?? branches[0] ?? null;
        return {
            configured: true,
            error: null,
            data: {
                consoleUrl: neon.consoleUrl(),
                postgresVersion: project.pg_version ?? null,
                region: project.region_id ?? null,
                restoreWindowHours: project.history_retention_seconds != null ? project.history_retention_seconds / 3600 : null,
                usage: usageOf(project),
                storage: { usedBytes: branch?.logical_size ?? 0, limitBytes: FREE_PLAN.STORAGE_BYTES },
                compute: endpoint && {
                    state: endpoint.current_state,
                    lastActiveAt: endpoint.last_active ?? null,
                    minCu: endpoint.autoscaling_limit_min_cu,
                    maxCu: endpoint.autoscaling_limit_max_cu,
                    choices: MAX_CU_CHOICES,
                },
            },
        };
    } catch (error) {
        logger.error("Couldn't read the database's usage from Neon", error);
        return { configured: true, error: error instanceof Error ? error.message : "Couldn't reach Neon's API.", data: null };
    }
};

const overview = async () => {
    const [neonPart, history, sent] = await Promise.all([
        neonOverview(),
        getSetting<BackupRecord[]>(BACKUP_LOG_KEY, []),
        warningsSent().catch(() => null),
    ]);
    const periodEnd = neonPart.data?.usage.periodEnd;

    return {
        neon: neonPart,
        warnings: {
            configured: neonConfigured(),
            recipient: process.env.SUPER_ADMIN_EMAIL?.trim() || null,
            thresholds: [...WARN_AT_PERCENT].reverse(),
            sent: sent && sent.periodEnd === periodEnd ? { compute: sent.compute, transfer: sent.transfer } : null,
        },
        backups: {
            agentConfigured: Boolean(envVars.BACKUP_AGENT_TOKEN),
            agent,
            request: backupRequest,
            history: Array.isArray(history) ? history : [],
        },
        cache: { entries: publicCacheSize(), maxAgeMinutes: PUBLIC_CACHE_MAX_AGE_MS / 60_000 },
        scheduler: { nextTickAt: nextTickAt()?.toISOString() ?? null },
        serverStartedAt,
    };
};

const setComputeMax = async (maxCu: number) => {
    try {
        const endpoints = await neon.endpoints();
        const endpoint = endpoints.find((entry) => entry.type === "read_write") ?? endpoints[0];
        if (!endpoint) throw new AppError(status.NOT_FOUND, "Neon has no compute for this project.");
        const updated = await neon.setMaxCu(endpoint.id, maxCu);
        logger.update("Database compute size changed", { maxCu });
        return { minCu: updated.autoscaling_limit_min_cu, maxCu: updated.autoscaling_limit_max_cu };
    } catch (error) {
        if (error instanceof AppError) throw error;
        throw new AppError(status.BAD_GATEWAY, error instanceof Error ? error.message : "Couldn't reach Neon's API.");
    }
};

const requestBackup = (by: string) => {
    backupRequest ??= { requestedAt: new Date().toISOString(), by };
    return backupRequest;
};

const cancelBackupRequest = () => {
    backupRequest = null;
};

const agentCheckIn = (info: { host: string | null; folder: string | null; pgDump: string | null }) => {
    agent = { seenAt: new Date().toISOString(), ...info };
    return { requested: backupRequest !== null, requestedAt: backupRequest?.requestedAt ?? null };
};

const recordBackup = async (record: BackupRecord) => {
    // Any backup that finishes answers a pending "Back up now"; a failed one
    // shows here, and the button can be pressed again.
    backupRequest = null;
    agent = { seenAt: new Date().toISOString(), host: record.host, folder: record.folder, pgDump: agent?.pgDump ?? null };
    const history = await getSetting<BackupRecord[]>(BACKUP_LOG_KEY, []);
    await setSetting(BACKUP_LOG_KEY, [record, ...(Array.isArray(history) ? history : [])].slice(0, KEEP_RECORDS));
    if (record.ok) logger.create("Backup recorded", { file: record.file, sizeBytes: record.sizeBytes });
    else logger.warn("Backup failed on the backup PC", { error: record.error });
};

export const SystemService = { overview, setComputeMax, requestBackup, cancelBackupRequest, agentCheckIn, recordBackup };
