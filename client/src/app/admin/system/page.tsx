"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, Info, Loader2, Moon, RotateCw, Trash2, XCircle, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import Panel from "@/components/admin/dashboard/Panel";
import ConsoleEyebrow from "@/components/shared/ConsoleEyebrow";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/useNow";
import { useSession } from "@/hooks/useSession";
import { confirmAction } from "@/lib/confirm";
import { getApiErrorMessage } from "@/lib/httpClient";
import { cn } from "@/lib/utils";
import { adminService } from "@/services/admin";
import type { BackupRecord, SystemOverview } from "@/types/admin.types";

const KEY = ["admin", "system"] as const;
const RISE = "animate-in fade-in slide-in-from-bottom-3 duration-700 ease-out fill-mode-both motion-reduce:animate-none";
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** The PC checks in every 2 minutes; quiet for longer than this, it's off. */
const ONLINE_WITHIN_MS = 6 * MINUTE;

type Tone = "ok" | "info" | "warn" | "danger" | "muted";
const TEXT: Record<Tone, string> = {
    ok: "text-syn-string",
    info: "text-syn-func",
    warn: "text-syn-number",
    danger: "text-destructive",
    muted: "text-muted-foreground",
};
const BAR: Record<Tone, string> = {
    ok: "bg-syn-string",
    info: "bg-syn-func",
    warn: "bg-syn-number",
    danger: "bg-destructive",
    muted: "bg-muted-foreground",
};
const BOX: Record<Tone, string> = {
    ok: "border-syn-string/40 bg-syn-string/5",
    info: "border-syn-func/40 bg-syn-func/5",
    warn: "border-syn-number/40 bg-syn-number/5",
    danger: "border-destructive/40 bg-destructive/5",
    muted: "border-border bg-surface",
};
const ICON: Record<Tone, typeof CheckCircle2> = { ok: CheckCircle2, info: Info, warn: AlertTriangle, danger: XCircle, muted: CircleDashed };

const toneOf = (percent: number): Tone => (percent >= 90 ? "danger" : percent >= 75 ? "warn" : percent >= 50 ? "info" : "ok");

// ---- Words for numbers and times (Dhaka time, like the rest of the console)

const bytes = (n: number) =>
    n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const hours = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString("en-US"));
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" });
const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
const daysUntil = (iso: string, now: number) => Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));
const ago = (iso: string, now: number) => {
    const minutes = Math.round((now - Date.parse(iso)) / MINUTE);
    if (minutes < 1) return "just now";
    if (minutes < 60) return `${minutes} min ago`;
    const h = Math.round(minutes / 60);
    return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};
const fromNow = (iso: string, now: number) => {
    const minutes = Math.round((Date.parse(iso) - now) / MINUTE);
    if (minutes < 1) return "any moment";
    if (minutes < 60) return `in ${minutes} min`;
    const h = Math.round(minutes / 60);
    return h < 48 ? `in ${h} h` : `in ${Math.round(h / 24)} days`;
};

/**
 * Database & backups: whether the site's database has room left this month
 * and how long it will last (on Neon's free plan the whole site stops when an
 * allowance runs out), its size, the warning emails — and the backups the
 * office PC keeps, with a button to take one now. Read from GET /system:
 * Neon's API for the usage, the PC's own check-ins for the backups.
 */
export default function AdminSystemPage() {
    const { data, isLoading, isFetching, refetch, dataUpdatedAt } = useQuery({
        queryKey: KEY,
        queryFn: adminService.system,
        // Quicker while a backup is waiting for the PC, so the result shows up.
        refetchInterval: (query) => (query.state.data?.backups.request ? 10_000 : 60_000),
        refetchOnWindowFocus: true,
    });

    return (
        <div className="space-y-6">
            <header className={cn("flex flex-wrap items-end justify-between gap-4", RISE)}>
                <div>
                    <ConsoleEyebrow />
                    <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Database &amp; backups</h1>
                    <p className="mt-1 max-w-2xl text-sm text-muted-foreground sm:text-base">
                        How much of this month&apos;s database allowance is left, how long it will last, and the backups on the office PC.
                        On Neon&apos;s free plan the whole site stops when an allowance runs out, so this page lets you see it coming.
                    </p>
                </div>
                {data && (
                    <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                        <RotateCw className={cn(isFetching && "animate-spin motion-reduce:animate-none")} />
                        {isFetching ? "Refreshing…" : `Updated ${new Date(dataUpdatedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}
                    </Button>
                )}
            </header>

            {isLoading ? (
                <div className="space-y-6" aria-busy>
                    <Skeleton className="h-20 rounded-card" />
                    <div className="grid gap-6 xl:grid-cols-2">
                        <Skeleton className="h-80 rounded-panel" />
                        <Skeleton className="h-80 rounded-panel" />
                    </div>
                    <Skeleton className="h-96 rounded-panel" />
                </div>
            ) : !data ? (
                <div className="rounded-card border border-dashed border-border p-10 text-center">
                    <p className="font-medium">Couldn&apos;t load the database&apos;s status.</p>
                    <Button variant="outline" className="mt-4" onClick={() => refetch()}>
                        Try again
                    </Button>
                </div>
            ) : (
                <Board data={data} />
            )}
        </div>
    );
}

function Board({ data }: { data: SystemOverview }) {
    const now = useNow(30_000);
    const { user } = useSession();
    const neon = data.neon.data;

    return (
        <>
            <Health data={data} now={now} />

            {neon && (
                <div className={cn("grid gap-6 xl:grid-cols-2", RISE)} style={{ animationDelay: "80ms" }}>
                    <ComputePanel usage={neon.usage} now={now} />
                    <LimitsPanel neon={neon} now={now} />
                </div>
            )}

            <div className={RISE} style={{ animationDelay: "140ms" }}>
                <BackupsPanel backups={data.backups} serverStartedAt={data.serverStartedAt} now={now} />
            </div>

            <div className={cn("grid gap-6 lg:grid-cols-2 2xl:grid-cols-3", RISE)} style={{ animationDelay: "200ms" }}>
                {neon?.compute && <SizePanel neon={neon} compute={neon.compute} canEdit={user?.role === "SUPER_ADMIN"} now={now} />}
                <WarningsPanel warnings={data.warnings} />
                <CachePanel cache={data.cache} scheduler={data.scheduler} now={now} />
            </div>
        </>
    );
}

// ---- The one-line verdict at the top

function Health({ data, now }: { data: SystemOverview; now: number }) {
    const { neon } = data;
    let tone: Tone;
    let title: string;
    let detail: ReactNode;

    if (!neon.configured) {
        tone = "muted";
        title = "Neon isn't connected";
        detail = "Set NEON_API_KEY and NEON_PROJECT_ID on the server (Render) to see the database's usage here.";
    } else if (!neon.data) {
        tone = "warn";
        title = "Couldn't reach Neon just now";
        detail = `${neon.error ?? "No answer from Neon's API."} The figures come back on the next refresh.`;
    } else {
        const { compute, transfer, periodEnd } = neon.data.usage;
        const resets = `${day(periodEnd)} (in ${plural(daysUntil(periodEnd, now), "day")})`;
        const outOf = compute.percent >= 100 ? "compute hours" : transfer.percent >= 100 ? "data transfer" : null;
        const runsOut = [compute.runsOutAt, transfer.runsOutAt].filter((at): at is string => Boolean(at)).sort()[0];
        if (outOf) {
            tone = "danger";
            title = "The database is suspended: the site is down";
            detail = `This month's ${outOf} are used up, so Neon has stopped the database until it resets on ${resets}. Upgrade the Neon project to a paid plan to bring it back now.`;
        } else if (runsOut) {
            tone = "warn";
            title = `At this pace, the database runs out on ${day(runsOut)}`;
            detail = `That's ${plural(daysUntil(runsOut, now), "day")} from now, before the allowance resets on ${resets}. Then the whole site stops. Upgrade the Neon project before then, or lower the database size below.`;
        } else {
            tone = "ok";
            title = "Enough for the whole month";
            detail = `At this pace the allowance lasts until it resets on ${resets}.`;
        }
    }

    const Icon = ICON[tone];
    return (
        <section aria-live="polite" className={cn("flex items-start gap-3 rounded-card border p-4 sm:p-5", BOX[tone], RISE)}>
            <Icon className={cn("mt-0.5 size-5 shrink-0", TEXT[tone])} aria-hidden />
            <div className="min-w-0">
                <h2 className="font-semibold">{title}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>
            </div>
        </section>
    );
}

// ---- Shared pieces

function Meter({ percent, label }: { percent: number; label: string }) {
    return (
        <div
            role="meter"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(Math.min(percent, 100))}
            className="h-2 overflow-hidden rounded-full bg-muted"
        >
            <div className={cn("h-full rounded-full transition-[width] duration-700", BAR[toneOf(percent)])} style={{ width: `${Math.min(100, Math.max(percent, 1))}%` }} />
        </div>
    );
}

function Facts({ children }: { children: ReactNode }) {
    return <dl className="divide-y divide-border">{children}</dl>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right text-sm font-medium">{children}</dd>
        </div>
    );
}

function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
    const Icon = ICON[tone];
    return (
        <div className={cn("flex items-start gap-2.5 rounded-md border px-3.5 py-3 text-sm", BOX[tone])}>
            <Icon className={cn("mt-0.5 size-4 shrink-0", TEXT[tone])} aria-hidden />
            <div className="min-w-0">{children}</div>
        </div>
    );
}

// ---- This month's compute hours

type Neon = NonNullable<SystemOverview["neon"]["data"]>;

function ComputePanel({ usage, now }: { usage: Neon["usage"]; now: number }) {
    const { compute, periodEnd } = usage;
    const tone = toneOf(compute.percent);

    return (
        <Panel
            id="compute-title"
            title="This month's database time"
            file="compute.json"
            footer={
                <>
                    <span>1 hour here = the smallest size (0.25 CU) awake for 4 hours</span>
                    <span>The database sleeps after 5 quiet minutes and uses nothing then</span>
                </>
            }
        >
            <div className="space-y-4 p-5 sm:p-6">
                <div>
                    <p className="font-mono text-3xl font-bold tracking-tight tabular-nums">
                        {hours(compute.usedCuHours)}
                        <span className="ml-2 font-sans text-base font-medium text-muted-foreground">of {compute.allowanceCuHours} hours used</span>
                    </p>
                    <p className={cn("text-sm font-medium", TEXT[tone])}>{Math.floor(compute.percent)}% of this month&apos;s compute hours (CU-hours)</p>
                </div>
                <Meter percent={compute.percent} label="Compute hours used this month" />
                <Facts>
                    <Fact label="Will it last?">
                        {compute.percent >= 100 ? (
                            <span className="text-destructive">Used up: the site is down until the reset</span>
                        ) : compute.runsOutAt ? (
                            <span className="text-syn-number">
                                No: runs out around {day(compute.runsOutAt)} ({plural(daysUntil(compute.runsOutAt, now), "day")} left)
                            </span>
                        ) : (
                            <span className="text-syn-string">Yes, the whole month at this pace</span>
                        )}
                    </Fact>
                    <Fact label="Resets">
                        {day(periodEnd)} · in {plural(daysUntil(periodEnd, now), "day")}
                    </Fact>
                    <Fact label="Awake this month">{hours(compute.awakeHours)} hours</Fact>
                </Facts>
            </div>
        </Panel>
    );
}

// ---- Data transfer and storage

function LimitsPanel({ neon, now }: { neon: Neon; now: number }) {
    const { transfer } = neon.usage;
    const storagePercent = (neon.storage.usedBytes / neon.storage.limitBytes) * 100;

    return (
        <Panel id="limits-title" title="Other limits" file="limits.json">
            <div className="space-y-6 p-5 sm:p-6">
                <Limit
                    label="Data sent this month"
                    used={bytes(transfer.usedBytes)}
                    limit={bytes(transfer.limitBytes)}
                    percent={transfer.percent}
                    note={
                        transfer.percent >= 100
                            ? "Used up: the site is down until the reset."
                            : transfer.runsOutAt
                              ? `At this pace it runs out around ${day(transfer.runsOutAt)} (${plural(daysUntil(transfer.runsOutAt, now), "day")} left). Running out stops the site, like the hours do.`
                              : "Lasts the month at this pace. Running out would stop the site, like the hours do."
                    }
                />
                <Limit
                    label="Storage"
                    used={bytes(neon.storage.usedBytes)}
                    limit={bytes(neon.storage.limitBytes)}
                    percent={storagePercent}
                    note="Doesn't reset. When it's full, nothing new can be saved (the site still opens)."
                />
            </div>
        </Panel>
    );
}

function Limit({ label, used, limit, percent, note }: { label: string; used: string; limit: string; percent: number; note: string }) {
    return (
        <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium">{label}</p>
                <p className="font-mono text-sm tabular-nums">
                    {used} <span className="text-muted-foreground">of {limit}</span>
                    <span className={cn("ml-2 font-semibold", TEXT[toneOf(percent)])}>{percent < 1 ? "<1" : Math.floor(percent)}%</span>
                </p>
            </div>
            <Meter percent={percent} label={label} />
            <p className="text-xs text-muted-foreground">{note}</p>
        </div>
    );
}

// ---- Backups on the office PC

const TRIGGER_LABEL: Record<BackupRecord["trigger"], string> = { daily: "Daily", requested: "Back up now", manual: "By hand on the PC" };

function BackupsPanel({ backups, serverStartedAt, now }: { backups: SystemOverview["backups"]; serverStartedAt: string; now: number }) {
    const queryClient = useQueryClient();
    const { agentConfigured, agent, request, history } = backups;
    const lastGood = history.find((record) => record.ok);
    const online = agent !== null && now - Date.parse(agent.seenAt) < ONLINE_WITHIN_MS;
    const pgDumpMissing = agent?.pgDump != null && !/^\d+(\.\d+)?$/.test(agent.pgDump);
    const stale = !lastGood || now - Date.parse(lastGood.finishedAt) > 2 * DAY;

    const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
    const ask = useMutation({
        mutationFn: adminService.requestBackup,
        onSuccess: () => toast.success("Asked the backup PC. It starts within 2 minutes if it's on."),
        onError: (error) => toast.error(getApiErrorMessage(error, "Couldn't ask for a backup.")),
        onSettled: refresh,
    });
    const cancel = useMutation({
        mutationFn: adminService.cancelBackupRequest,
        onError: (error) => toast.error(getApiErrorMessage(error, "Couldn't cancel it.")),
        onSettled: refresh,
    });

    const pc = !agentConfigured ? (
        <span className="text-muted-foreground">Not set up</span>
    ) : !agent ? (
        <span className="text-muted-foreground">Not seen since the server restarted ({ago(serverStartedAt, now)})</span>
    ) : online ? (
        <span className="text-syn-string">
            Online{agent.host ? ` · ${agent.host}` : ""} · checked in {ago(agent.seenAt, now)}
        </span>
    ) : (
        <span className="text-syn-number">Off or offline · last seen {ago(agent.seenAt, now)}</span>
    );

    return (
        <Panel
            id="backups-title"
            title="Backups"
            file="backups/"
            actions={
                agentConfigured &&
                !request && (
                    <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => ask.mutate()} disabled={ask.isPending}>
                        {ask.isPending ? <Loader2 className="animate-spin" /> : <RotateCw />} Back up now
                    </Button>
                )
            }
            footer={
                <>
                    <span>The PC keeps the newest 30 backups</span>
                    <span>Restoring one: server/README.md → Backups</span>
                </>
            }
        >
            <div className="space-y-5 p-5 sm:p-6">
                {!agentConfigured ? (
                    <Notice tone="muted">
                        <p className="font-medium">Backups aren&apos;t set up yet.</p>
                        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
                            <li>
                                Put the same <code className="font-mono text-xs">BACKUP_AGENT_TOKEN</code> on Render and in <code className="font-mono text-xs">server/.env.production</code> on the PC.
                            </li>
                            <li>
                                On the PC: <code className="font-mono text-xs">sudo apt install postgresql-client-18</code>, then{" "}
                                <code className="font-mono text-xs">server/scripts/backup-agent/install.sh &quot;/path/to/backup folder&quot;</code>.
                            </li>
                        </ol>
                    </Notice>
                ) : (
                    <>
                        <div className="grid gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
                            <Cell label="Backup PC">{pc}</Cell>
                            <Cell label="Last backup">
                                {lastGood ? (
                                    <span className={stale ? "text-syn-number" : undefined}>
                                        {ago(lastGood.finishedAt, now)}
                                        {lastGood.sizeBytes != null && ` · ${bytes(lastGood.sizeBytes)}`}
                                    </span>
                                ) : (
                                    <span className="text-syn-number">None yet</span>
                                )}
                            </Cell>
                            <Cell label="Next backup">
                                {request ? (
                                    "Now, when the PC checks in"
                                ) : lastGood ? (
                                    Date.parse(lastGood.finishedAt) + DAY > now ? (
                                        `${fromNow(new Date(Date.parse(lastGood.finishedAt) + DAY).toISOString(), now)}, if the PC is on`
                                    ) : (
                                        "As soon as the PC is on"
                                    )
                                ) : (
                                    "As soon as the PC is on"
                                )}
                            </Cell>
                        </div>

                        {request && (
                            <Notice tone="info">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <p>
                                        <Loader2 className="mr-1.5 inline size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                                        Waiting for the PC: asked {ago(request.requestedAt, now)} by {request.by}.{" "}
                                        {online ? "It starts within 2 minutes." : "It starts when the PC is next on."}
                                    </p>
                                    <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
                                        Cancel
                                    </Button>
                                </div>
                            </Notice>
                        )}
                        {pgDumpMissing && (
                            <Notice tone="warn">
                                The PC can&apos;t back up: PostgreSQL 18&apos;s backup tool is {agent?.pgDump}. On the PC, run{" "}
                                <code className="font-mono text-xs">sudo apt install postgresql-client-18</code>.
                            </Notice>
                        )}
                        {stale && !pgDumpMissing && history.length > 0 && (
                            <Notice tone="warn">No good backup for over 2 days. Is the PC on, and is the backup drive plugged in?</Notice>
                        )}
                        {agent?.folder && (
                            <p className="text-xs text-muted-foreground">
                                Saved on the PC in <code className="break-all font-mono">{agent.folder}</code>
                            </p>
                        )}

                        <BackupHistory history={history} now={now} />
                    </>
                )}
            </div>
        </Panel>
    );
}

function Cell({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-0.5 text-sm font-medium">{children}</p>
        </div>
    );
}

function BackupHistory({ history, now }: { history: BackupRecord[]; now: number }) {
    if (history.length === 0) return <p className="text-sm text-muted-foreground">No backups reported yet.</p>;
    return (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
                <caption className="sr-only">The latest backups</caption>
                <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                        <th scope="col" className="py-2 pr-4 font-medium">When</th>
                        <th scope="col" className="py-2 pr-4 font-medium">Result</th>
                        <th scope="col" className="py-2 pr-4 text-right font-medium">Size</th>
                        <th scope="col" className="py-2 pr-4 text-right font-medium">Tables</th>
                        <th scope="col" className="py-2 font-medium">Why</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-border">
                    {history.slice(0, 15).map((record) => (
                        <tr key={`${record.startedAt}-${record.file ?? "failed"}`}>
                            <td className="py-2 pr-4 whitespace-nowrap">
                                {when(record.finishedAt)} <span className="text-xs text-muted-foreground">· {ago(record.finishedAt, now)}</span>
                            </td>
                            <td className="py-2 pr-4">
                                {record.ok ? (
                                    <span className="inline-flex items-center gap-1 text-syn-string">
                                        <CheckCircle2 className="size-3.5" aria-hidden /> Saved
                                    </span>
                                ) : (
                                    <span className="inline-flex items-start gap-1 text-destructive" title={record.error ?? undefined}>
                                        <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                                        <span className="line-clamp-2">Failed{record.error ? `: ${record.error}` : ""}</span>
                                    </span>
                                )}
                            </td>
                            <td className="py-2 pr-4 text-right font-mono tabular-nums">{record.sizeBytes != null ? bytes(record.sizeBytes) : "—"}</td>
                            <td className="py-2 pr-4 text-right font-mono tabular-nums">{record.tables ?? "—"}</td>
                            <td className="py-2 text-muted-foreground">{TRIGGER_LABEL[record.trigger]}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ---- The database's size

function SizePanel({ neon, compute, canEdit, now }: { neon: Neon; compute: NonNullable<Neon["compute"]>; canEdit: boolean; now: number }) {
    const queryClient = useQueryClient();
    const change = useMutation({
        mutationFn: adminService.setDatabaseMaxCu,
        onSuccess: (result) => toast.success(`The database can now grow to ${result.maxCu} CU.`),
        onError: (error) => toast.error(getApiErrorMessage(error, "Couldn't change the size.")),
        onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
    });
    const asleep = compute.state === "idle";

    const choose = async (cu: number) => {
        if (cu === compute.maxCu || change.isPending) return;
        const bigger = cu > compute.maxCu;
        const confirmed = await confirmAction({
            title: `Let the database grow to ${cu} CU?`,
            text: bigger
                ? "Busy times get faster, but the month's hours run out faster too."
                : "The month's hours last longer, but busy times may be a little slower.",
            confirmText: "Change",
            tone: "default",
        });
        if (confirmed) change.mutate(cu);
    };

    return (
        <Panel
            id="size-title"
            title="Database size"
            file="compute.ts"
            actions={
                <a
                    href={neon.consoleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-sm px-1.5 py-1 font-mono text-[0.7rem] text-muted-foreground hover:text-foreground"
                >
                    Open Neon <ExternalLink className="size-3" aria-hidden />
                </a>
            }
        >
            <div className="space-y-4 p-5 sm:p-6">
                <p className="flex items-center gap-2 text-sm font-medium">
                    {asleep ? <Moon className="size-4 text-syn-func" aria-hidden /> : <Zap className="size-4 text-syn-number" aria-hidden />}
                    {asleep ? "Asleep, using no hours" : "Awake"}
                    {compute.lastActiveAt && <span className="font-normal text-muted-foreground">· last busy {ago(compute.lastActiveAt, now)}</span>}
                </p>

                <div>
                    <p id="max-size-label" className="text-sm font-medium">
                        Largest size when busy
                    </p>
                    <p className="text-xs text-muted-foreground">
                        Bigger is faster with many students on, but spends the month&apos;s hours faster. 1 CU suits the free plan.
                    </p>
                    <div role="radiogroup" aria-labelledby="max-size-label" className="mt-2.5 inline-flex overflow-hidden rounded-md border border-border">
                        {compute.choices.map((cu) => {
                            const selected = cu === compute.maxCu;
                            return (
                                <button
                                    key={cu}
                                    type="button"
                                    role="radio"
                                    aria-checked={selected}
                                    disabled={!canEdit || change.isPending}
                                    onClick={() => choose(cu)}
                                    className={cn(
                                        "border-l border-border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors first:border-l-0",
                                        selected ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-secondary",
                                        !canEdit && !selected && "text-muted-foreground",
                                        "disabled:cursor-not-allowed",
                                    )}
                                >
                                    {cu} CU
                                </button>
                            );
                        })}
                    </div>
                    {!canEdit && <p className="mt-1.5 text-xs text-muted-foreground">Only a super admin can change this.</p>}
                </div>

                <Facts>
                    <Fact label="Smallest size">{compute.minCu} CU</Fact>
                    {neon.restoreWindowHours != null && <Fact label="Neon can rewind">the last {plural(Math.round(neon.restoreWindowHours), "hour")}</Fact>}
                    {neon.postgresVersion != null && <Fact label="PostgreSQL">{neon.postgresVersion}</Fact>}
                    {neon.region && <Fact label="Region">{neon.region.replace(/^aws-/, "")}</Fact>}
                </Facts>
            </div>
        </Panel>
    );
}

// ---- Warning emails

function WarningsPanel({ warnings }: { warnings: SystemOverview["warnings"] }) {
    const levels = warnings.thresholds.map((at) => `${at}%`).join(", ");
    const sent = (level: number | undefined) => (level ? `${level}% warning sent` : "None this month");

    return (
        <Panel id="warnings-title" title="Warning emails" file="alerts.json">
            <div className="space-y-4 p-5 sm:p-6">
                {warnings.configured ? (
                    <p className="text-sm">
                        Emails{" "}
                        {warnings.recipient ? (
                            <span className="font-medium break-all">{warnings.recipient}</span>
                        ) : (
                            <span className="font-medium text-syn-number">nobody yet (set SUPER_ADMIN_EMAIL)</span>
                        )}{" "}
                        when the hours or the data sent pass {levels} of the month&apos;s allowance.
                    </p>
                ) : (
                    <Notice tone="muted">Off: set NEON_API_KEY and NEON_PROJECT_ID on the server to turn them on.</Notice>
                )}
                <Facts>
                    <Fact label="Database time">{sent(warnings.sent?.compute)}</Fact>
                    <Fact label="Data sent">{sent(warnings.sent?.transfer)}</Fact>
                </Facts>
            </div>
        </Panel>
    );
}

// ---- The visitor cache and the scheduler

function CachePanel({ cache, scheduler, now }: { cache: SystemOverview["cache"]; scheduler: SystemOverview["scheduler"]; now: number }) {
    const queryClient = useQueryClient();
    const clear = useMutation({
        mutationFn: adminService.clearPublicCache,
        onSuccess: (result) => toast.success(result.cleared ? `Cleared ${plural(result.cleared, "saved page")}.` : "The cache was already empty."),
        onError: (error) => toast.error(getApiErrorMessage(error, "Couldn't clear the cache.")),
        onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
    });

    return (
        <Panel id="cache-title" title="Saving the database's time" file="cache.json">
            <div className="space-y-4 p-5 sm:p-6">
                <p className="text-sm text-muted-foreground">
                    Course pages are kept for visitors for up to {cache.maxAgeMinutes} minutes, so people browsing don&apos;t wake the database. Any change
                    on the site clears them at once.
                </p>
                <Facts>
                    <Fact label="Saved pages right now">{cache.entries}</Fact>
                    <Fact label="Scheduler's next run">
                        {scheduler.nextTickAt ? (
                            <span title={when(scheduler.nextTickAt)}>{fromNow(scheduler.nextTickAt, now)}</span>
                        ) : (
                            "Running now"
                        )}
                    </Fact>
                </Facts>
                <p className="text-xs text-muted-foreground">The scheduler sleeps until the next module release, reminder or session is due.</p>
                <Button size="sm" variant="outline" onClick={() => clear.mutate()} disabled={clear.isPending}>
                    {clear.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Clear saved pages
                </Button>
            </div>
        </Panel>
    );
}
