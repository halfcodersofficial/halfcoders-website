import { envVars } from "../config/env";
import { dhakaWhen } from "../utils/dhakaTime";
import { sendEmail } from "../utils/email";
import { logger } from "../utils/logger";
import { getSetting, setSetting } from "../utils/platformSettings";

/**
 * An early warning before Neon's monthly compute allowance runs out. On the
 * free plan, using it up suspends the database until the month resets: the
 * whole site down for days (November 2026), and Neon sends no warning first.
 * So every few hours this reads the project's usage from Neon's API — the
 * management API, not the database, so it doesn't keep the database awake —
 * and emails the super admin as it crosses 50%, 75%, 90% and 100%, with the
 * day it runs out at the month's pace so far.
 *
 * Neon calls these project figures approximate; close enough to warn by.
 * Off unless NEON_API_KEY and NEON_PROJECT_ID are set.
 */
const CHECK_EVERY_MS = 3 * 60 * 60_000;
const WARN_AT_PERCENT = [100, 90, 75, 50] as const;

/** The highest level already warned about in which period, so a restart doesn't send it again. */
const WARNED_KEY = "ops.neonUsageWarned";
type Warned = { periodEnd: string; percent: number };

let timer: ReturnType<typeof setInterval> | null = null;
let warned: Warned | null = null;

/** The fields used from Neon's `GET /projects/{id}`. */
interface NeonProject {
    /** Compute time weighted by size: a second at 0.25 CU counts 0.25. */
    compute_time_seconds?: number;
    consumption_period_start?: string;
    consumption_period_end?: string;
}

const readProject = async (apiKey: string, projectId: string) => {
    const response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`, {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Neon API answered ${response.status} ${response.statusText}`);
    const { project } = (await response.json()) as { project: NeonProject };
    return project;
};

/** When the allowance runs out at this period's pace so far — null if not before the period ends. */
const runsOutAt = (used: number, allowance: number, start: Date, end: Date) => {
    const now = Date.now();
    const elapsed = now - start.getTime();
    if (used <= 0 || used >= allowance || elapsed <= 0) return null;
    const at = new Date(now + ((allowance - used) / used) * elapsed);
    return at < end ? at : null;
};

const warningText = (used: number, allowance: number, percent: number, start: Date, end: Date) => {
    const reset = dhakaWhen(end);
    if (percent >= 100) {
        return {
            title: "The database is suspended: this month's compute is used up",
            message:
                `Neon has used all ${allowance} compute hours (CU-hours) for this month, so it has suspended the database ` +
                `and the site is down until the allowance resets on ${reset}. Upgrade the Neon project to a paid plan to bring it back now.`,
        };
    }
    const runsOut = runsOutAt(used, allowance, start, end);
    return {
        title: `Database: ${Math.floor(percent)}% of this month's compute used`,
        message:
            `Neon has used about ${Math.round(used)} of the ${allowance} compute hours (CU-hours) this month. ` +
            (runsOut ? `At this pace it runs out around ${dhakaWhen(runsOut)}. ` : `At this pace it lasts until the reset on ${reset}. `) +
            `When it runs out, Neon suspends the database and the whole site is down until ${reset}. ` +
            `To be safe, upgrade the Neon project to a paid plan before then.`,
    };
};

const check = async () => {
    const { API_KEY, PROJECT_ID, MONTHLY_CU_HOURS } = envVars.NEON;
    if (!API_KEY || !PROJECT_ID) return;
    try {
        const project = await readProject(API_KEY, PROJECT_ID);
        const used = (project.compute_time_seconds ?? 0) / 3600;
        const percent = (used / MONTHLY_CU_HOURS) * 100;
        const level = WARN_AT_PERCENT.find((at) => percent >= at);
        if (!level) return;

        const periodEnd = project.consumption_period_end ?? "";
        // Asks the database only once there's something to warn about, and
        // then once per boot — after that it's remembered here.
        warned ??= await getSetting<Warned | null>(WARNED_KEY, null);
        if (warned?.periodEnd === periodEnd && warned.percent >= level) return;

        const start = new Date(project.consumption_period_start ?? Date.now());
        const end = new Date(periodEnd || Date.now());
        const { title, message } = warningText(used, MONTHLY_CU_HOURS, percent, start, end);
        logger.warn(title, { usedCuHours: Math.round(used), allowance: MONTHLY_CU_HOURS, periodEnd });

        const to = process.env.SUPER_ADMIN_EMAIL?.trim();
        if (to) {
            await sendEmail({
                to,
                subject: title,
                templateName: "notification",
                templateData: {
                    title,
                    message,
                    actionUrl: `https://console.neon.tech/app/projects/${encodeURIComponent(PROJECT_ID)}`,
                    actionLabel: "Open Neon",
                },
            });
        }
        // Only once it's sent (a failed send tries again next check). Remembered
        // here even if saving fails — at 100% the database can't take the write.
        warned = { periodEnd, percent: level };
        await setSetting(WARNED_KEY, warned);
    } catch (error) {
        logger.error("Neon usage check failed", error);
    }
};

export const startNeonUsageWatch = () => {
    if (timer) return;
    if (!envVars.NEON.API_KEY || !envVars.NEON.PROJECT_ID) {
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
