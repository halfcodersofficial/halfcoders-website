import { envVars } from "../config/env";

/**
 * Neon's management API (console.neon.tech): the database's usage this month
 * and its compute's settings, for the admin's "Database & backups" page and
 * the early warning (lib/neonUsage.ts). It never touches the database itself,
 * so reading it doesn't keep the database awake.
 */
const API = "https://console.neon.tech/api/v2";

/**
 * The free plan's other limits (Neon's docs, December 2026). Using up the
 * month's data transfer suspends the database like compute does; full
 * storage stops writes.
 */
export const FREE_PLAN = {
    STORAGE_BYTES: 1024 ** 3,
    TRANSFER_BYTES: 5 * 1024 ** 3,
} as const;

/** The compute sizes the admin page offers as a maximum (the free plan goes up to 2 CU). */
export const MAX_CU_CHOICES = [0.25, 0.5, 1, 2] as const;

export interface NeonProject {
    pg_version?: number;
    region_id?: string;
    /** Compute time weighted by size: a second at 0.25 CU counts 0.25. Neon calls it approximate. */
    compute_time_seconds?: number;
    /** Wall-clock time the compute was awake. */
    active_time_seconds?: number;
    data_transfer_bytes?: number;
    consumption_period_start?: string;
    consumption_period_end?: string;
    /** How far back Neon itself can restore the database, in seconds. */
    history_retention_seconds?: number;
}

export interface NeonEndpoint {
    id: string;
    type: string;
    /** "active", "idle" (asleep) or "init". */
    current_state: string;
    last_active?: string;
    autoscaling_limit_min_cu: number;
    autoscaling_limit_max_cu: number;
}

export interface NeonBranch {
    id: string;
    name: string;
    default?: boolean;
    logical_size?: number;
}

export const neonConfigured = () => Boolean(envVars.NEON.API_KEY && envVars.NEON.PROJECT_ID);

const call = async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
    const { API_KEY, PROJECT_ID } = envVars.NEON;
    if (!API_KEY || !PROJECT_ID) throw new Error("Neon's API isn't set up: NEON_API_KEY and NEON_PROJECT_ID.");
    const response = await fetch(`${API}/projects/${encodeURIComponent(PROJECT_ID)}${path}`, {
        method: init.method ?? "GET",
        headers: { Authorization: `Bearer ${API_KEY}`, Accept: "application/json", "Content-Type": "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Neon's API answered ${response.status} ${response.statusText}`.trim());
    return (await response.json()) as T;
};

export const neon = {
    project: () => call<{ project: NeonProject }>("").then((body) => body.project),
    endpoints: () => call<{ endpoints: NeonEndpoint[] }>("/endpoints").then((body) => body.endpoints),
    branches: () => call<{ branches: NeonBranch[] }>("/branches").then((body) => body.branches),
    /** Bigger is quicker under load, but spends the month's compute hours faster. */
    setMaxCu: (endpointId: string, maxCu: number) =>
        call<{ endpoint: NeonEndpoint }>(`/endpoints/${encodeURIComponent(endpointId)}`, {
            method: "PATCH",
            body: { endpoint: { autoscaling_limit_min_cu: Math.min(0.25, maxCu), autoscaling_limit_max_cu: maxCu } },
        }).then((body) => body.endpoint),
    consoleUrl: () => `https://console.neon.tech/app/projects/${encodeURIComponent(envVars.NEON.PROJECT_ID ?? "")}`,
};
