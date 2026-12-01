import { envVars } from "../config/env";
import { dhakaWhen } from "../utils/dhakaTime";
import { sendEmail } from "../utils/email";
import { logger } from "../utils/logger";
import { getSetting, setSetting } from "../utils/platformSettings";
import { FREE_PLAN, neon, neonConfigured, type NeonProject } from "./neon";

/**
 * An early warning before the database runs out of the month's allowance. On
 * Neon's free plan, using up either the compute hours or the data transfer
 * suspends the database until the month resets: the whole site down for days
 * (November 2026), and Neon sends no warning first. So every few hours this
 * reads the usage from Neon's API (lib/neon.ts, not the database, so it
 * doesn't keep the database awake) and emails the super admin as either one
 * crosses 50%, 75%, 90% and 100%, with the day it runs out at the month's
 * pace so far.
 *
 * Neon calls these figures approximate; close enough to warn by. Off unless
 * NEON_API_KEY and NEON_PROJECT_ID are set.
 */
const CHECK_EVERY_MS = 3 * 60 * 60_000;
export const WARN_AT_PERCENT = [100, 90, 75, 50] as const;

type Metric = "compute" | "transfer";
const METRICS: Metric[] = ["compute", "transfer"];

/** The highest level already warned about for each, and in which period, so a restart doesn't send one again. */
const WARNED_KEY = "ops.neonUsageWarned";
export type Warned = { periodEnd: string } & Record<Metric, number>;

let timer: ReturnType<typeof setInterval> | null = null;
let warned: Warned | null = null;

/** When `used` reaches `limit` at this period's pace so far — null if not before the period ends. */
const runsOutAt = (used: number, limit: number, start: Date, end: Date) => {
    const now = Date.now();
    const elapsed = now - start.getTime();
    if (used <= 0 || used >= limit || elapsed <= 0) return null;
    const at = new Date(now + ((limit - used) / used) * elapsed);
    return at < end ? at : null;
};

/** The month's usage against the plan, as the admin page shows it and the warnings read it. */
export const usageOf = (project: NeonProject) => {
    const start = new Date(project.consumption_period_start ?? Date.now());
    const end = new Date(project.consumption_period_end ?? Date.now());
    const usedCuHours = (project.compute_time_seconds ?? 0) / 3600;
    const allowanceCuHours = envVars.NEON.MONTHLY_CU_HOURS;
    const transferBytes = project.data_transfer_bytes ?? 0;
    return {
        periodStart: start.toISOString(),
        periodEnd: end.toISOString(),
        compute: {
            usedCuHours,
            allowanceCuHours,
            percent: (usedCuHours / allowanceCuHours) * 100,
            awakeHours: (project.active_time_seconds ?? 0) / 3600,
            runsOutAt: runsOutAt(usedCuHours, allowanceCuHours, start, end)?.toISOString() ?? null,
        },
        transfer: {
            usedBytes: transferBytes,
            limitBytes: FREE_PLAN.TRANSFER_BYTES,
            percent: (transferBytes / FREE_PLAN.TRANSFER_BYTES) * 100,
            runsOutAt: runsOutAt(transferBytes, FREE_PLAN.TRANSFER_BYTES, start, end)?.toISOString() ?? null,
        },
    };
};
type Usage = ReturnType<typeof usageOf>;

/** Reads an older stored shape (`{ periodEnd, percent }`, compute only) too. */
const parseWarned = (stored: unknown): Warned | null => {
    if (!stored || typeof stored !== "object") return null;
    const row = stored as Record<string, unknown>;
    return { periodEnd: String(row.periodEnd ?? ""), compute: Number(row.compute ?? row.percent ?? 0), transfer: Number(row.transfer ?? 0) };
};

/** What's been warned about this period, for the admin page. */
export const warningsSent = async () => {
    warned ??= parseWarned(await getSetting<unknown>(WARNED_KEY, null));
    return warned;
};

const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(bytes < 1024 ** 3 ? 2 : 1)} GB`;

const warningText = (metric: Metric, usage: Usage) => {
    const reset = dhakaWhen(new Date(usage.periodEnd));
    const { compute, transfer } = usage;
    const what =
        metric === "compute"
            ? { name: "compute hours", used: `about ${Math.round(compute.usedCuHours)} of the ${compute.allowanceCuHours} compute hours (CU-hours)` }
            : { name: "data transfer", used: `about ${gb(transfer.usedBytes)} of the ${gb(transfer.limitBytes)} of data transfer` };
    const { percent, runsOutAt: runsOut } = usage[metric];

    if (percent >= 100) {
        return {
            title: `The database is suspended: this month's ${what.name} are used up`,
            message:
                `Neon has used all of this month's ${what.name}, so it has suspended the database and the site is down until ` +
                `the allowance resets on ${reset}. Upgrade the Neon project to a paid plan to bring it back now.`,
        };
    }
    return {
        title: `Database: ${Math.floor(percent)}% of this month's ${what.name} used`,
        message:
            `Neon has used ${what.used} this month. ` +
            (runsOut ? `At this pace it runs out around ${dhakaWhen(new Date(runsOut))}. ` : `At this pace it lasts until the reset on ${reset}. `) +
            `When it runs out, Neon suspends the database and the whole site is down until ${reset}. ` +
            `To be safe, upgrade the Neon project to a paid plan before then. The admin's "Database & backups" page shows the details.`,
    };
};

const levelOf = (percent: number) => WARN_AT_PERCENT.find((at) => percent >= at) ?? 0;

const check = async () => {
    if (!neonConfigured()) return;
    try {
        const usage = usageOf(await neon.project());
        const levels = { compute: levelOf(usage.compute.percent), transfer: levelOf(usage.transfer.percent) };
        if (!levels.compute && !levels.transfer) return;

        // Asks the database only once there's something to warn about, and
        // then once per boot — after that it's remembered here.
        const sent = await warningsSent();
        let current: Warned = sent?.periodEnd === usage.periodEnd ? sent : { periodEnd: usage.periodEnd, compute: 0, transfer: 0 };

        for (const metric of METRICS) {
            if (levels[metric] <= current[metric]) continue;
            const { title, message } = warningText(metric, usage);
            logger.warn(title, { metric, percent: Math.round(usage[metric].percent), periodEnd: usage.periodEnd });

            const to = process.env.SUPER_ADMIN_EMAIL?.trim();
            if (to) {
                await sendEmail({
                    to,
                    subject: title,
                    templateName: "notification",
                    templateData: { title, message, actionUrl: neon.consoleUrl(), actionLabel: "Open Neon" },
                });
            }
            // Only once it's sent (a failed send tries again next check).
            // Remembered here even if saving fails — at 100% the database can't take the write.
            current = { ...current, [metric]: levels[metric] };
            warned = current;
            await setSetting(WARNED_KEY, current);
        }
    } catch (error) {
        logger.error("Neon usage check failed", error);
    }
};

export const startNeonUsageWatch = () => {
    if (timer) return;
    if (!neonConfigured()) {
        logger.info("Neon usage warning is off: set NEON_API_KEY and NEON_PROJECT_ID to turn it on");
        return;
    }
    timer = setInterval(() => void check(), CHECK_EVERY_MS);
    void check();
};

export const stopNeonUsageWatch = () => {
    if (timer) clearInterval(timer);
    timer = null;
};
