"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import {
    ArrowRight,
    Award,
    BookOpen,
    BookOpenText,
    CalendarCheck2,
    CheckCircle2,
    Clapperboard,
    ClipboardCheck,
    Flame,
    Gift,
    Headphones,
    Link2,
    ListTree,
    Play,
    Video,
} from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import ProgressRing from "@/components/shared/ProgressRing";
import RoleGuard from "@/components/shared/RoleGuard";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SafeImage } from "@/components/ui/safe-image";
import { Skeleton } from "@/components/ui/skeleton";
import { STUDENT_ROLES } from "@/lib/access";
import { cn, formatDate } from "@/lib/utils";
import { dashboardService } from "@/services";
import { conceptualService, liveClassService } from "@/services/conceptual";
import type { ConceptualCourse, ConceptualCourseSummary, ConceptualRecording } from "@/types/conceptual.types";
import type { Enrollment, LessonType, StudentDashboard, UpNextPlan } from "@/types/domain.types";

const COURSE_FILTERS = [
    { value: "", label: "All" },
    { value: "ACTIVE", label: "Active" },
    { value: "COMPLETED", label: "Completed" },
];

const pickOne = <T,>(pool: T[]): T => pool[Math.floor(Math.random() * pool.length)];

/**
 * What shows under the name when there's no course to resume. A streak in
 * progress gets called out by name — everything else rotates through a small
 * pool so it doesn't read as the same canned line every single visit.
 */
const NEXT_COURSE_PROMPT_POOL = [
    "Ready to start your next course?",
    "What do you want to learn today?",
    "Your next course is just a click away.",
    "Let's pick up something new today.",
];

const nextCoursePromptFor = (streakDays: number, fallback: string) =>
    streakDays > 0 ? `Keep your ${streakDays}-day streak going — start a new course!` : fallback;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** An extra rather than a course they came for: free with a course they have (a reward), or a free course. */
const isExtraCourse = (enrollment: Enrollment) => Boolean(enrollment.rewardWith) || enrollment.course.pricing === "FREE";

/** Page-load rise, staggered with `delay-*`; CSS, so it runs from the first paint. */
const RISE = "animate-in fade-in slide-in-from-bottom-3 duration-700 ease-out fill-mode-both motion-reduce:animate-none";

/** Only students have a learning home. The surrounding layout applies the same rule. */
export default function StudentDashboardPage() {
    return (
        <RoleGuard allow={STUDENT_ROLES}>
            <StudentDashboardView />
        </RoleGuard>
    );
}

function StudentDashboardView() {
    const [courseFilter, setCourseFilter] = useState("");
    // Picked once per visit, so the line doesn't re-roll on every refetch.
    const [nextCoursePromptPick] = useState(() => pickOne(NEXT_COURSE_PROMPT_POOL));

    const { data, isLoading } = useQuery({
        queryKey: ["dashboard", "student"],
        queryFn: dashboardService.student,
        // Kept current without a reload: a notification refreshes it at once
        // (useNotificationSocket); coming back to the tab, or every couple of
        // minutes, catches anything that came without one.
        refetchOnWindowFocus: true,
        refetchInterval: 2 * 60_000,
    });
    // The courses with conceptual session recordings — the same list as the
    // Conceptual Sessions page, so watching one there updates the card here.
    const conceptual = useQuery({ queryKey: ["conceptual", "my-courses"], queryFn: conceptualService.myCourses });
    // …and each one's recordings, topic by topic: the player's own query, so a
    // recording watched there shows ticked here.
    const conceptualCourses = useQueries({
        queries: (conceptual.data ?? []).map((summary) => ({
            queryKey: ["conceptual", "course", summary.course.slug],
            queryFn: () => conceptualService.course(summary.course.slug),
        })),
    });

    if (isLoading || !data) {
        return (
            <div className="container-page space-y-8 py-8 sm:py-10">
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
                    <div className="space-y-8">
                        <Skeleton className="h-64 rounded-panel" />
                        <Skeleton className="h-72 rounded-card" />
                    </div>
                    <Skeleton className="h-96 rounded-card" />
                </div>
            </div>
        );
    }

    const { continueLearning, enrollments } = data;

    // Streaks are per course (Bootcamp and Traditional earn them under
    // different rules), so there's no single number: the course being
    // resumed shows its own, else whichever course's streak is longest.
    const bestStreak = Math.max(0, ...enrollments.map((e) => e.streak?.currentStreakDays ?? 0));
    const streakEnrollment =
        enrollments.find((e) => e.id === continueLearning?.id && e.streak) ??
        [...enrollments].sort((a, b) => (b.streak?.currentStreakDays ?? 0) - (a.streak?.currentStreakDays ?? 0))[0];

    // The courses they came for first; under them, the extras — reward courses
    // (free with a course they have) and free courses — in a section of their own.
    const ownCourses = enrollments.filter((enrollment) => !isExtraCourse(enrollment));
    const rewardCourses = enrollments.filter(isExtraCourse);

    const filteredEnrollments = courseFilter
        ? ownCourses.filter((enrollment) => enrollment.status === courseFilter)
        : ownCourses;

    // Under them, each in a section of its own: the reward and free courses,
    // then every conceptual session recording.
    const recordings = conceptual.data ?? [];

    return (
        <div className="container-page space-y-8 py-8 sm:py-10">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">My learning</h1>
                    <p lang="bn" className="text-sm font-medium text-muted-foreground sm:text-base">
                        নিজের খাটা নিজে খেটে খাও, আটকে গেলে সাপোর্ট সেশনে আসো।
                    </p>
                </div>
                {bestStreak > 0 && (
                    <p className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2.5 py-1 text-sm">
                        <Flame className="size-4 text-syn-number" aria-hidden />
                        <span className="font-semibold">{bestStreak}-day</span> streak
                    </p>
                )}
            </header>

            {/* Up next and the courses on the left, the week beside them —
                on a phone: up next, the week, then the courses. `grid-cols-1`
                (not the implicit `auto` column) so a long one-line course
                name can't stretch the column past the screen. */}
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
                <div className={cn(RISE, "min-w-0 lg:col-start-1 lg:row-start-1")}>
                    {continueLearning ? (
                        <UpNext enrollment={continueLearning} />
                    ) : (
                        <NothingToResume
                            hasCourses={enrollments.length > 0}
                            prompt={nextCoursePromptFor(bestStreak, nextCoursePromptPick)}
                        />
                    )}
                </div>

                <aside className={cn(RISE, "delay-100 min-w-0 space-y-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start")}>
                    {streakEnrollment?.streak && streakEnrollment.streak.history.length > 0 && (
                        <StreakWeek enrollment={streakEnrollment} />
                    )}
                    <ComingUp data={data} />
                </aside>

                {enrollments.length > 0 && (
                    <div className={cn(RISE, "delay-200 min-w-0 space-y-12 lg:col-start-1 lg:row-start-2")}>
                        {ownCourses.length > 0 && (
                            <section>
                                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                                    <h2 className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
                                        <span aria-hidden className="h-5 w-1 rounded-full bg-primary" />
                                        My courses
                                        <span className="text-base font-normal text-muted-foreground">({ownCourses.length})</span>
                                    </h2>

                                    <div role="group" aria-label="Filter courses" className="flex border-b border-border">
                                        {COURSE_FILTERS.map((filter) => {
                                            const isActive = courseFilter === filter.value;
                                            return (
                                                <button
                                                    key={filter.value || "all"}
                                                    type="button"
                                                    aria-pressed={isActive}
                                                    onClick={() => setCourseFilter(filter.value)}
                                                    className={cn(
                                                        "-mb-px border-b-2 px-3 py-1.5 text-sm font-medium transition-colors",
                                                        isActive
                                                            ? "border-primary text-foreground"
                                                            : "border-transparent text-muted-foreground hover:text-foreground",
                                                    )}
                                                >
                                                    {filter.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                {filteredEnrollments.length === 0 ? (
                                    <p className="rounded-card border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                                        No {courseFilter.toLowerCase()} courses.
                                    </p>
                                ) : (
                                    <div className="grid grid-cols-1 gap-5">
                                        {filteredEnrollments.map((enrollment) => (
                                            <MainCourseCard key={enrollment.id} enrollment={enrollment} />
                                        ))}
                                    </div>
                                )}
                            </section>
                        )}

                        {rewardCourses.length > 0 && (
                            <section aria-labelledby="extras-title">
                                <div className="mb-5">
                                    <h2 id="extras-title" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
                                        <span aria-hidden className="h-5 w-1 rounded-full bg-syn-number" />
                                        Reward &amp; free courses
                                        <span className="text-base font-normal text-muted-foreground">({rewardCourses.length})</span>
                                    </h2>
                                    <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">
                                        Courses that came free with yours, and free courses you joined. Learn them any time.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                    {rewardCourses.map((enrollment) => (
                                        <CourseTile key={enrollment.id} enrollment={enrollment} />
                                    ))}
                                </div>
                            </section>
                        )}

                        {recordings.length > 0 && (
                            <ConceptualSessions
                                summaries={recordings}
                                courses={conceptualCourses.map((query) => ({ data: query.data, isError: query.isError }))}
                            />
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

/** "Week 01 · Programming fundamentals", in the course's own words for its milestones and modules. */
const whereAt = (enrollment: Enrollment) => {
    const parts: string[] = [];
    if (enrollment.currentMilestone) {
        parts.push(
            `${enrollment.course.milestoneLabel ?? "Milestone"} ${pad2(enrollment.currentMilestone.order)} · ${enrollment.currentMilestone.title}`,
        );
    }
    if (enrollment.currentModule) {
        parts.push(`${enrollment.course.moduleLabel ?? "Module"} ${pad2(enrollment.currentModule.order)} · ${enrollment.currentModule.title}`);
    }
    return parts;
};

/** "12 min", "1 h 5 min" — never "0 min" for a lesson that has a length at all. */
const minutesLabel = (seconds: number) => {
    const total = Math.max(1, Math.round(seconds / 60));
    const h = Math.floor(total / 60);
    const m = total % 60;
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};

const LESSON_KIND: Record<LessonType, { label: string; verb: string; icon: typeof Play }> = {
    VIDEO: { label: "Video", verb: "Play", icon: Play },
    TEXT: { label: "Reading", verb: "Read", icon: BookOpenText },
    RESOURCE: { label: "Resource", verb: "Open", icon: Link2 },
};

/**
 * The course to go back to, on the same dark stage as the player's play
 * cover: the thumbnail glowing behind, the very lesson the player will open,
 * and a play button ringed by how much of that lesson is already watched.
 * The play button's link covers the whole stage, so anywhere on it goes in.
 * Underneath, the course as a route of its milestones, filled as far as the
 * student has come.
 */
function UpNext({ enrollment }: { enrollment: Enrollment & { upNext?: UpNextPlan } }) {
    const href = `/learn/${enrollment.course.slug}`;
    const plan = enrollment.upNext;
    const lesson = plan?.nextLesson ?? null;
    const started = enrollment.progress > 0 || (plan?.completedLessons ?? 0) > 0;
    const place = whereAt(enrollment);

    const kind = lesson ? LESSON_KIND[lesson.type] : null;
    const timed = Boolean(lesson && lesson.type === "VIDEO" && lesson.duration > 0);
    const watched = lesson && timed ? Math.min(lesson.watchedSeconds, lesson.duration) : 0;
    // A few seconds in is an accidental click, not somewhere to resume from.
    const midLesson = Boolean(lesson) && watched >= 10;

    const verb = midLesson ? "Resume" : (kind?.verb ?? (started ? "Resume" : "Start"));
    const KindIcon = kind?.icon;

    // What's left of a half-watched video; its full length is in the meta line.
    const left = lesson && midLesson ? `${minutesLabel(lesson.duration - watched)} left` : null;

    // With a lesson to open, the ring is that lesson; without one, the course.
    const ringValue = lesson ? (midLesson ? (watched / lesson.duration) * 100 : 0) : enrollment.progress;

    let eyebrow = started ? "Pick up where you left off" : "Ready when you are";
    if (lesson && !midLesson) eyebrow = started ? "Up next" : "Your first lesson";

    return (
        <section className="editor group/stage relative isolate overflow-hidden rounded-panel border border-editor-line shadow-panel">
            <SafeImage
                src={enrollment.course.thumbnail}
                alt=""
                fill
                sizes="900px"
                className="-z-10 scale-125 object-cover opacity-50 blur-3xl saturate-150 transition-opacity duration-500 group-hover/stage:opacity-65"
                fallback={null}
            />
            <span aria-hidden className="absolute inset-0 -z-10 bg-linear-to-r from-editor via-editor/90 to-editor/50" />
            <p className="flex items-center justify-between gap-3 border-b border-editor-line bg-editor-panel/80 px-5 py-2 text-xs font-semibold text-editor-muted">
                <span>Continue learning</span>
                <span className="text-syn-string">{enrollment.progress}% complete</span>
            </p>

            <div className="grid grid-cols-1 gap-6 p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:grid-cols-[12rem_minmax(0,1fr)_auto]">
                <div className="relative hidden aspect-video overflow-hidden rounded-md bg-white/5 shadow-2xl ring-1 ring-white/10 lg:block">
                    <SafeImage
                        src={enrollment.course.thumbnail}
                        alt=""
                        fill
                        sizes="192px"
                        className="object-cover transition-transform duration-500 group-hover/stage:scale-105"
                        fallback={<BookOpen className="size-7 text-white/50" />}
                    />
                </div>

                <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-syn-func">{eyebrow}</p>

                    {lesson ? (
                        <>
                            <h2 className="mt-2 line-clamp-2 text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                                {lesson.title}
                            </h2>
                            <p className="mt-2 truncate text-sm font-medium text-white/75">{enrollment.course.title}</p>
                            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/55">
                                {KindIcon && (
                                    <span className="inline-flex items-center gap-1.5 font-medium text-white/80">
                                        <KindIcon className="size-3.5 text-syn-func" aria-hidden />
                                        <span className="tabular-nums">
                                            {kind?.label}
                                            {lesson.duration > 0 && ` · ${minutesLabel(lesson.duration)}`}
                                        </span>
                                    </span>
                                )}
                                <span aria-hidden className="size-1 rounded-full bg-white/25" />
                                <span className="tabular-nums">
                                    {enrollment.course.moduleLabel ?? "Module"} {pad2(lesson.module.order)} · {lesson.module.title}
                                </span>
                            </p>
                        </>
                    ) : (
                        <>
                            <h2 className="mt-2 text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                                {enrollment.course.title}
                            </h2>
                            {place.length > 0 && (
                                <ul className="mt-3 space-y-1 text-sm text-white/70">
                                    {place.map((line) => (
                                        <li key={line} className="flex items-center gap-2">
                                            <span aria-hidden className="size-1.5 shrink-0 rounded-[1px] bg-syn-func" />
                                            <span className="truncate">{line}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </>
                    )}
                </div>

                <Link
                    href={href}
                    aria-label={`${verb} ${lesson ? `“${lesson.title}”, ${enrollment.course.title}` : enrollment.course.title}`}
                    className="group flex items-center gap-4 justify-self-start rounded-full outline-none after:absolute after:inset-0 after:rounded-panel after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-violet-400/80 md:flex-col md:gap-2 md:justify-self-center"
                >
                    <ProgressRing
                        value={ringValue}
                        size={132}
                        stroke={6}
                        fillIn
                        trackClassName="stroke-white/10"
                        className="max-md:-m-4 max-md:scale-75"
                    >
                        <span className="grid size-24 place-items-center rounded-full bg-primary shadow-[0_12px_40px_-8px_rgb(116_50_240/0.8)] transition-transform duration-300 group-hover:scale-105">
                            {lesson && lesson.type !== "VIDEO" && KindIcon ? (
                                <KindIcon className="size-9 text-white" aria-hidden />
                            ) : (
                                <svg viewBox="0 0 24 24" className="ml-1 size-9 fill-white" aria-hidden>
                                    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
                                </svg>
                            )}
                        </span>
                    </ProgressRing>
                    <span className="text-sm font-semibold md:text-xs">
                        {lesson ? verb : `${enrollment.progress}% complete`}
                        {left && <span className="font-medium tabular-nums text-white/60"> · {left}</span>}
                    </span>
                </Link>
            </div>

            {plan && plan.totalLessons > 0 && plan.milestones.length > 0 && (
                <CourseRoute
                    plan={plan}
                    milestoneLabel={enrollment.course.milestoneLabel ?? "Milestone"}
                    progress={enrollment.progress}
                />
            )}
        </section>
    );
}

/**
 * The whole course as one bar, filled by the share of its lessons done, with
 * a marker at the end of the fill while there's a next lesson to go to.
 * Pointer-transparent, so the stage's link still takes the click.
 */
function CourseRoute({ plan, milestoneLabel, progress }: { plan: UpNextPlan; milestoneLabel: string; progress: number }) {
    const currentId = plan.nextLesson?.milestone.id;
    const current = plan.milestones.find((m) => m.id === currentId);
    const share = Math.min(1, plan.completedLessons / plan.totalLessons);

    return (
        <div className="pointer-events-none border-t border-white/10 px-6 pb-6 pt-5 sm:px-8">
            <div className="flex items-baseline justify-between gap-4 text-xs">
                <p className="min-w-0 truncate text-white/55">
                    {current ? (
                        <>
                            <span className="font-semibold text-white/90">
                                {milestoneLabel} {pad2(current.order)}
                            </span>{" "}
                            of {pad2(plan.milestones.length)} · {current.title}
                        </>
                    ) : (
                        `${pad2(plan.milestones.length)} ${milestoneLabel.toLowerCase()}s`
                    )}
                </p>
                <p className="shrink-0 tabular-nums text-white/55">
                    <span className="font-semibold text-white/90">{plan.completedLessons}</span>/{plan.totalLessons} lessons
                    <span className="mx-1.5 text-white/25">·</span>
                    {progress}%
                </p>
            </div>

            <div
                role="img"
                aria-label={`${plan.completedLessons} of ${plan.totalLessons} lessons done`}
                className="relative mt-3 h-1.5 rounded-full bg-white/10"
            >
                {share > 0 && (
                    <span
                        className="up-next-fill absolute inset-y-0 left-0 rounded-full bg-syn-string"
                        style={{ width: `${share * 100}%`, animationDelay: "300ms" }}
                    />
                )}
                {plan.nextLesson && (
                    <span
                        aria-hidden
                        className="up-next-marker absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
                        style={{ left: `${share * 100}%`, animationDelay: "450ms" }}
                    />
                )}
            </div>
        </div>
    );
}

function NothingToResume({ hasCourses, prompt }: { hasCourses: boolean; prompt: string }) {
    return (
        <section className="editor relative isolate overflow-hidden rounded-panel border border-editor-line p-6 shadow-panel sm:p-10">
            <span aria-hidden className="bg-grid pointer-events-none absolute inset-0 -z-10 opacity-70" />
            <p className="text-xs font-semibold uppercase tracking-wider text-syn-func">{hasCourses ? "All caught up" : "Start learning"}</p>
            <h2 className="mt-2 max-w-xl text-balance text-2xl font-bold leading-tight tracking-tight sm:text-3xl">
                {hasCourses ? "You've finished every course you're enrolled in." : "Your first course is waiting."}
            </h2>
            <p className="mt-2 text-editor-muted">{prompt}</p>
            <Button asChild size="lg" variant="brand" className="mt-6 px-7">
                <Link href="/courses">
                    Browse courses <ArrowRight />
                </Link>
            </Button>
        </section>
    );
}

/**
 * The last seven streak days of one course as a row of cells — lit with a
 * flame where the student was active. Traditional courses count calendar
 * days; bootcamps count module releases, so their cells are dated.
 */
function StreakWeek({ enrollment }: { enrollment: Enrollment }) {
    const streak = enrollment.streak!;
    const days = streak.currentStreakDays;
    const isBootcamp = streak.courseType === "BOOTCAMP";

    return (
        <section className="rounded-card border border-border bg-card p-5 shadow-card">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="text-xs font-semibold text-muted-foreground">Streak</p>
                    <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tracking-tight">
                        <Flame className={cn("size-5", days > 0 ? "text-syn-number" : "text-muted-foreground/50")} />
                        {days}
                        <span className="text-base font-normal text-muted-foreground">{days === 1 ? "day" : "days"}</span>
                    </p>
                </div>
                <Link href="/dashboard/streak" className="text-xs font-semibold text-primary hover:underline">
                    Calendar
                </Link>
            </div>

            <ol className="mt-4 grid grid-cols-7 gap-1.5">
                {streak.history.slice(-7).map((day) => {
                    const date = new Date(day.date);
                    return (
                        <li key={day.date} className="flex flex-col items-center gap-1.5">
                            <span
                                title={`${formatDate(date)} — ${day.isActive ? "active" : "missed"}`}
                                className={cn(
                                    "grid aspect-square w-full place-items-center rounded-sm",
                                    day.isActive ? "bg-syn-number text-white" : "border border-dashed border-border bg-secondary/50",
                                )}
                            >
                                {day.isActive && <Flame className="size-4" aria-hidden />}
                            </span>
                            <span className="text-[0.625rem] font-medium uppercase text-muted-foreground">
                                {isBootcamp
                                    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
                                    : date.toLocaleDateString("en-GB", { weekday: "narrow" })}
                            </span>
                        </li>
                    );
                })}
            </ol>

            <p className="mt-3 truncate text-xs text-muted-foreground">
                {isBootcamp ? "Last module releases" : "Last 7 days"} · {enrollment.course.title}
            </p>
        </section>
    );
}

type AgendaItem = {
    key: string;
    at: Date;
    kind: "session" | "assignment" | "class";
    title: string;
    courseTitle: string;
    href: string;
    isLive?: boolean;
    detail: ReactNode;
};

const dayLabel = (date: Date) => {
    const today = new Date();
    const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diff = Math.round((startOf(date) - startOf(today)) / 86_400_000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
};

const timeOf = (date: Date) => date.toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true });

/**
 * What's ahead, as one agenda: support sessions, live classes and assignment
 * deadlines together, by day. Whatever's on now leads, with its Join button.
 */
function ComingUp({ data }: { data: StudentDashboard }) {
    const liveClasses = useQuery({ queryKey: ["learning", "live-classes", "mine"], queryFn: liveClassService.mine });
    const items: AgendaItem[] = [
        ...(liveClasses.data ?? []).map((liveClass): AgendaItem => ({
            key: `class:${liveClass.id}`,
            at: new Date(liveClass.startsAt),
            kind: "class",
            title: liveClass.title,
            courseTitle: liveClass.course?.title ?? "",
            href: `/learn/${liveClass.course?.slug}/conceptual`,
            isLive: liveClass.isLive,
            detail: `Live class · ${liveClass.durationMinutes} min${liveClass.topic ? ` · ${liveClass.topic.title}` : ""}`,
        })),
        ...data.upcomingSupport.map((session): AgendaItem => ({
            key: `session:${session.id}`,
            at: new Date(session.startTime),
            kind: "session",
            title: session.title ?? "Support session",
            courseTitle: session.course.title,
            href: `/learn/${session.course.slug}/support`,
            isLive: session.isLive,
            detail: (
                <span className="inline-flex items-center gap-1.5">
                    <Avatar src={session.mentor.image} name={session.mentor.name} size={16} />
                    {session.mentor.name}
                </span>
            ),
        })),
        ...data.upcomingAssignments
            .filter((assignment) => assignment.deadline)
            .map((assignment): AgendaItem => ({
                key: `assignment:${assignment.id}`,
                at: new Date(assignment.deadline!),
                kind: "assignment",
                title: assignment.title,
                courseTitle: assignment.course.title,
                href: `/learn/${assignment.course.slug}?assignment=${assignment.id}`,
                detail: `${assignment.totalMarks} marks`,
            })),
    ].sort((a, b) => Number(Boolean(b.isLive)) - Number(Boolean(a.isLive)) || a.at.getTime() - b.at.getTime());

    const groups: { label: string; items: AgendaItem[] }[] = [];
    for (const item of items) {
        const label = item.isLive ? "Now" : dayLabel(item.at);
        const last = groups[groups.length - 1];
        if (last && last.label === label) last.items.push(item);
        else groups.push({ label, items: [item] });
    }

    return (
        <section className="rounded-card border border-border bg-card shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
                <h2 className="font-semibold">Coming up</h2>
                <span className="text-xs text-muted-foreground">Sessions, classes & deadlines</span>
            </div>

            {groups.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                    <span className="grid size-11 place-items-center rounded-md border border-success/30 bg-success/5 text-success">
                        <CalendarCheck2 className="size-5" />
                    </span>
                    <p className="font-medium">You&apos;re all caught up</p>
                    <p className="text-sm text-muted-foreground">No sessions, classes or deadlines ahead right now.</p>
                </div>
            ) : (
                <div className="space-y-5 px-5 py-4">
                    {groups.map((group) => (
                        <div key={group.label}>
                            <p
                                className={cn(
                                    "mb-2 text-xs font-semibold uppercase tracking-[0.12em]",
                                    group.label === "Now" ? "text-success" : "text-muted-foreground",
                                )}
                            >
                                {group.label}
                            </p>
                            <ul className="space-y-2">
                                {group.items.map((item) => (
                                    <li key={item.key}>
                                        <Link
                                            href={item.href}
                                            className={cn(
                                                "group flex items-start gap-3 rounded-md border p-3 transition-colors",
                                                item.isLive
                                                    ? "border-success/30 bg-success/5 hover:bg-success/10"
                                                    : "border-transparent hover:border-border hover:bg-secondary/50",
                                            )}
                                        >
                                            <span
                                                className={cn(
                                                    "relative grid size-9 shrink-0 place-items-center rounded-md",
                                                    item.isLive
                                                        ? "bg-success text-white"
                                                        : item.kind === "assignment"
                                                            ? "bg-syn-number/10 text-syn-number"
                                                            : "bg-primary/10 text-primary",
                                                )}
                                            >
                                                {item.isLive && (
                                                    <span className="absolute inset-0 animate-ping rounded-md bg-success opacity-40 motion-reduce:animate-none" />
                                                )}
                                                {item.kind === "session" ? (
                                                    <Headphones className="relative size-4" />
                                                ) : item.kind === "class" ? (
                                                    <Video className="relative size-4" />
                                                ) : (
                                                    <ClipboardCheck className="relative size-4" />
                                                )}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-baseline justify-between gap-2">
                                                    <span className="truncate text-sm font-semibold">{item.title}</span>
                                                    <span className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                                                        {item.isLive ? (
                                                            <span className="font-semibold text-success">Join now</span>
                                                        ) : item.kind === "assignment" ? (
                                                            `Due ${timeOf(item.at)}`
                                                        ) : (
                                                            timeOf(item.at)
                                                        )}
                                                    </span>
                                                </span>
                                                <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                                                    {item.courseTitle}
                                                </span>
                                                <span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span>
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

/** What to call the course's progress, in words. */
const progressWords = (enrollment: Enrollment) =>
    enrollment.status === "COMPLETED"
        ? "Completed"
        : enrollment.progress > 0
            ? `${enrollment.progress}% complete`
            : "Not started yet";

/**
 * A course the student came for, across the whole column: its picture on
 * the left, left alone — no badge over the course's own artwork — and beside
 * it where they are, how far they've got, and the way back in. On a phone
 * the picture sits on top.
 */
function MainCourseCard({ enrollment }: { enrollment: Enrollment }) {
    const href = `/learn/${enrollment.course.slug}`;
    const isCompleted = enrollment.status === "COMPLETED";
    const started = enrollment.progress > 0;
    const streakDays = enrollment.streak?.currentStreakDays ?? 0;
    const place = whereAt(enrollment);

    return (
        <article className="group flex flex-col overflow-hidden rounded-card border border-border bg-card transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-card-hover sm:flex-row">
            {/* At least 16:9, and as tall as the details beside it. The whole
                picture always shows — nothing of the course's artwork is cut
                off — and any room above and below it is filled with a soft,
                blurred copy of the same picture rather than a bare band. */}
            <Link
                href={href}
                tabIndex={-1}
                aria-hidden
                className="relative isolate aspect-video shrink-0 overflow-hidden bg-secondary sm:w-1/2 sm:max-w-md"
            >
                <SafeImage
                    src={enrollment.course.thumbnail}
                    alt=""
                    fill
                    sizes="64px"
                    className="-z-10 scale-125 object-cover opacity-70 blur-2xl saturate-150"
                    fallback={null}
                    wrapperClassName="absolute inset-0 -z-10"
                />
                <span aria-hidden className="absolute inset-0 -z-10 bg-black/25" />
                <SafeImage
                    src={enrollment.course.thumbnail}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 100vw, 448px"
                    className="object-contain drop-shadow-[0_8px_24px_rgb(0_0_0/0.35)] transition-transform duration-500 group-hover:scale-[1.02]"
                    fallback={<BookOpen className="size-8 text-muted-foreground" />}
                    wrapperClassName="absolute inset-0"
                />
            </Link>

            <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-sm border border-border bg-secondary/60 px-2 py-0.5 font-mono text-[0.6875rem] font-medium text-muted-foreground">
                        {enrollment.course.courseType === "BOOTCAMP" ? "Bootcamp" : "Self-paced"}
                    </span>
                    <span
                        className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                            isCompleted
                                ? "bg-success/15 text-success"
                                : started
                                    ? "bg-primary/10 text-primary"
                                    : "bg-secondary text-muted-foreground",
                        )}
                    >
                        {isCompleted && <CheckCircle2 className="size-3.5" aria-hidden />}
                        {isCompleted ? "Completed" : started ? "In progress" : "Not started"}
                    </span>
                </div>

                <h3 className="mt-3 line-clamp-2 text-lg font-bold leading-snug tracking-tight sm:text-xl">
                    <Link href={href} className="transition-colors hover:text-primary">
                        {enrollment.course.title}
                    </Link>
                </h3>

                {isCompleted && enrollment.completedAt ? (
                    <p className="mt-2 text-sm text-muted-foreground">Completed {formatDate(enrollment.completedAt)}</p>
                ) : place.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                        {place.map((line) => (
                            <li key={line} className="flex min-w-0 items-center gap-2">
                                <span aria-hidden className="size-1.5 shrink-0 rounded-[1px] bg-primary/70" />
                                <span className="truncate">{line}</span>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2 text-sm text-muted-foreground">Enrolled {formatDate(enrollment.startedAt)}</p>
                )}

                <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-medium tabular-nums text-muted-foreground">{progressWords(enrollment)}</span>
                        {streakDays > 0 && (
                            <span className="inline-flex items-center gap-1 font-semibold">
                                <Flame className="size-3.5 text-syn-number" aria-hidden />
                                {streakDays}-day streak
                            </span>
                        )}
                    </div>
                    <Progress
                        value={enrollment.progress}
                        className="h-1.5"
                        barClassName={isCompleted ? "bg-success" : "bg-brand"}
                    />
                </div>

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                    <Button asChild size="sm" className="px-4">
                        <Link href={href}>{isCompleted ? "Review course" : started ? "Continue" : "Start course"}</Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                        <Link href={`${href}/outline`}>
                            <ListTree /> Outline
                        </Link>
                    </Button>
                    {enrollment.certificate && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/certificate/${enrollment.certificate.certificateNo}`}>
                                <Award /> Certificate
                            </Link>
                        </Button>
                    )}
                </div>
            </div>
        </article>
    );
}

/** One enrolled course: its thumbnail framed with a progress ring, where the student is, and the way back in. */
function CourseTile({ enrollment }: { enrollment: Enrollment }) {
    const href = `/learn/${enrollment.course.slug}`;
    const isCompleted = enrollment.status === "COMPLETED";
    const streakDays = enrollment.streak?.currentStreakDays ?? 0;
    const place = whereAt(enrollment)[0];

    return (
        <article className="group flex flex-col overflow-hidden rounded-card border border-border bg-card transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-card-hover">
            <Link href={href} tabIndex={-1} aria-hidden className="relative aspect-video overflow-hidden bg-secondary">
                <SafeImage
                    src={enrollment.course.thumbnail}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 100vw, 420px"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                    fallback={<BookOpen className="size-8 text-muted-foreground" />}
                />
                {/* Dark glass, so it reads over any thumbnail, and always labelled —
                    an empty ring alone looked like a blank disc. */}
                <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-2 rounded-sm bg-editor/85 py-1 pl-1 pr-2.5 text-xs font-semibold text-editor-fg shadow-lg">
                    {isCompleted ? (
                        <span className="grid size-7 place-items-center rounded-full bg-success">
                            <CheckCircle2 className="size-4" />
                        </span>
                    ) : (
                        <ProgressRing value={enrollment.progress} size={28} stroke={3} fillIn trackClassName="stroke-white/25">
                            <span aria-hidden />
                        </ProgressRing>
                    )}
                    <span className="tabular-nums">
                        {isCompleted ? "Done" : enrollment.progress > 0 ? `${enrollment.progress}%` : "Not started"}
                    </span>
                </span>
                {streakDays > 0 && (
                    <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-sm bg-background/90 px-2 py-0.5 text-xs font-semibold">
                        <Flame className="size-3.5 text-syn-number" />
                        {streakDays}-day streak
                    </span>
                )}
            </Link>

            <div className="flex flex-1 flex-col px-4 pb-4 pt-3.5">
                <p className="truncate text-xs font-medium text-muted-foreground">
                    {isCompleted && enrollment.completedAt
                        ? `Completed ${formatDate(enrollment.completedAt)}`
                        : place ?? `Enrolled ${formatDate(enrollment.startedAt)}`}
                </p>
                <h3 className="mt-1.5 line-clamp-2 font-bold leading-snug tracking-tight">
                    <Link href={href} className="transition-colors hover:text-primary">
                        {enrollment.course.title}
                    </Link>
                </h3>
                {enrollment.rewardWith ? (
                    <p className="mt-2 flex min-w-0 items-center gap-1.5 text-xs font-medium text-syn-number">
                        <Gift className="size-3.5 shrink-0" aria-hidden />
                        <span className="truncate">
                            Reward with <span className="text-foreground">{enrollment.rewardWith.title}</span>
                        </span>
                    </p>
                ) : (
                    enrollment.course.pricing === "FREE" && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-syn-number">
                            <Gift className="size-3.5 shrink-0" aria-hidden />
                            Free course
                        </p>
                    )
                )}

                <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
                    <Button asChild size="sm" className="px-4">
                        <Link href={href}>
                            {isCompleted ? "Review course" : enrollment.progress > 0 ? "Continue" : "Start course"}
                        </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                        <Link href={`${href}/outline`}>
                            <ListTree /> Outline
                        </Link>
                    </Button>
                    {enrollment.certificate && (
                        <Button asChild size="sm" variant="outline">
                            <Link href={`/certificate/${enrollment.certificate.certificateNo}`}>
                                <Award /> Certificate
                            </Link>
                        </Button>
                    )}
                </div>
            </div>
        </article>
    );
}

/**
 * Every conceptual session recording of the student's courses, in a section
 * of its own under the courses: course by course (named when there's more
 * than one), topic by topic, each recording a card that opens the player at
 * it — ticked once watched.
 */
function ConceptualSessions({
    summaries,
    courses,
}: {
    summaries: ConceptualCourseSummary[];
    /** Each summary's recordings, in the same order. */
    courses: { data: ConceptualCourse | undefined; isError: boolean }[];
}) {
    const total = summaries.reduce((sum, summary) => sum + summary.recordings, 0);
    const watched = summaries.reduce((sum, summary) => sum + summary.watched, 0);
    const several = summaries.length > 1;

    return (
        <section aria-labelledby="conceptual-title">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                    <h2 id="conceptual-title" className="flex items-center gap-2.5 text-xl font-bold tracking-tight">
                        <span aria-hidden className="h-5 w-1 rounded-full bg-syn-func" />
                        Conceptual sessions
                        <span className="text-base font-normal text-muted-foreground">({total})</span>
                    </h2>
                    <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">
                        Every live conceptual class of your courses, recorded and up the day after. Watch them any time
                        <span className="tabular-nums"> — {watched === total ? "all watched" : `${watched} of ${total} watched`}</span>.
                    </p>
                </div>
                <Button asChild size="sm" variant="outline">
                    <Link href="/conceptual-sessions">
                        <Clapperboard /> All recordings
                    </Link>
                </Button>
            </div>

            <div className="space-y-8">
                {summaries.map((summary, index) => {
                    const { data, isError } = courses[index] ?? { data: undefined, isError: false };
                    const topics = data?.topics.filter((topic) => topic.sessions.length > 0) ?? [];
                    return (
                        <div key={summary.course.id} className="space-y-6">
                            {several && (
                                <h3 className="flex items-center gap-2 font-semibold leading-snug">
                                    <BookOpen className="size-4 shrink-0 text-syn-func" aria-hidden />
                                    <span className="min-w-0 truncate">{summary.course.title}</span>
                                </h3>
                            )}

                            {isError ? (
                                <p className="rounded-card border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                                    Couldn&apos;t load these recordings.{" "}
                                    <Link href={`/learn/${summary.course.slug}/conceptual`} className="font-medium text-primary hover:underline">
                                        Open them in the player
                                    </Link>
                                    .
                                </p>
                            ) : !data ? (
                                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                    {Array.from({ length: Math.min(summary.recordings, 3) }, (_, i) => (
                                        <li key={i}>
                                            <Skeleton className="aspect-video rounded-card" />
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                topics.map((topic) => {
                                    const topicWatched = topic.sessions.filter((session) => session.isWatched).length;
                                    return (
                                        <div key={topic.id}>
                                            <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                                <Video className="size-4 shrink-0 text-syn-func" aria-hidden />
                                                <span className="font-semibold">{topic.title}</span>
                                                <span className="text-xs tabular-nums text-muted-foreground">
                                                    {topicWatched === topic.sessions.length
                                                        ? "All watched"
                                                        : `${topicWatched}/${topic.sessions.length} watched`}
                                                </span>
                                            </p>
                                            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                                                {topic.sessions.map((session) => (
                                                    <RecordingCard key={session.id} slug={summary.course.slug} session={session} />
                                                ))}
                                            </ul>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

/** One recording: its picture, length and title, ticked once watched. Opens the player at it. */
function RecordingCard({ slug, session }: { slug: string; session: ConceptualRecording }) {
    return (
        <li>
            <Link
                href={`/learn/${slug}/conceptual?session=${session.id}`}
                className="group flex h-full flex-col overflow-hidden rounded-card border border-border bg-card transition-[border-color,box-shadow] hover:border-primary/50 hover:shadow-card-hover"
            >
                <span className="relative block aspect-video overflow-hidden bg-secondary">
                    <SafeImage
                        src={session.thumbnail}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 100vw, 300px"
                        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                        fallback={<Clapperboard className="size-7 text-muted-foreground" />}
                    />
                    <span className="absolute inset-0 bg-linear-to-t from-black/60 via-black/5 to-transparent" />
                    <span className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary shadow-[0_10px_30px_-6px_rgb(116_50_240/0.8)] ring-4 ring-white/15 transition-transform duration-300 group-hover:scale-110">
                        <svg viewBox="0 0 24 24" className="ml-0.5 size-5 fill-white" aria-hidden>
                            <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
                        </svg>
                    </span>
                    {session.isWatched && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-sm bg-editor/85 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-white">
                            <CheckCircle2 className="size-3.5 text-success" aria-hidden /> Watched
                        </span>
                    )}
                    {session.durationLabel && (
                        <span className="absolute bottom-2 right-2 rounded-sm bg-editor/85 px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold tabular-nums text-white">
                            {session.durationLabel}
                        </span>
                    )}
                </span>
                <span className="px-3.5 pb-3.5 pt-3">
                    <span
                        className={cn(
                            "line-clamp-2 text-sm font-semibold leading-snug transition-colors group-hover:text-primary",
                            session.isWatched && "text-muted-foreground",
                        )}
                    >
                        {session.title}
                    </span>
                </span>
            </Link>
        </li>
    );
}
