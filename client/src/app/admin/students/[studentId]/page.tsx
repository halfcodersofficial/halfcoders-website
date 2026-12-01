"use client";

import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
    Activity,
    AlertTriangle,
    Ban,
    CalendarDays,
    CheckCircle2,
    Clock,
    Copy,
    KeyRound,
    Mail,
    MessageCircle,
    MonitorSmartphone,
    Phone,
    ShieldAlert,
    Trash2,
    UserPlus,
    ZoomIn,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import DetailTabs from "@/components/admin/DetailTabs";
import EnrollStudentModal from "@/components/admin/EnrollStudentModal";
import { studentOption } from "@/components/admin/pickers";
import { StatusPill } from "@/components/admin/StatusPill";
import { percentLabel } from "@/components/admin/studentDetail/format";
import { StudentCourses } from "@/components/admin/studentDetail/StudentCourses";
import { StudentOverviewTab } from "@/components/admin/studentDetail/StudentOverviewTab";
import { StudentProfileTab } from "@/components/admin/studentDetail/StudentProfileTab";
import { studentAccessKey, StudentDevicesTab } from "@/components/admin/studentDetail/StudentDevicesTab";
import { StudentQuizzesTab } from "@/components/admin/studentDetail/StudentQuizzesTab";
import { StudentPayments, StudentSupport } from "@/components/admin/studentDetail/StudentRecords";
import { StudentSubmissions } from "@/components/admin/studentDetail/StudentSubmissions";
import { useStudentActions } from "@/components/admin/useStudentActions";
import ProgressRing from "@/components/shared/ProgressRing";
import { Avatar } from "@/components/ui/avatar";
import { BackButton } from "@/components/ui/back-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PhotoViewer } from "@/components/ui/photo-viewer";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/httpClient";
import { cn, formatBDT, formatDate } from "@/lib/utils";
import { adminService } from "@/services/admin";
import type { StudentAccess, StudentOverview } from "@/types/admin.types";

const TABS = ["overview", "courses", "assignments", "quizzes", "devices", "profile", "payments", "support"] as const;
type TabId = (typeof TABS)[number];

/**
 * One student, in full: everything on their profile, each course week by
 * week, every assignment with its marks and who gave them, their quizzes
 * course by course (with each answer), the devices and places their account
 * is used from, payments and support visits — and what an admin does to a
 * student: enrol them, send a password reset, sign a device out, block them.
 * Everything they did is on its own page, /activity.
 */
export default function AdminStudentDetailPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const [tab, setTab] = useState<TabId>("overview");

    // `?tab=` opens a tab directly — a course-request notification links to "profile".
    useEffect(() => {
        const requested = new URLSearchParams(window.location.search).get("tab");
        if (requested && TABS.includes(requested as TabId)) setTab(requested as TabId);
    }, []);
    const [courseId, setCourseId] = useState("");
    const [enrolling, setEnrolling] = useState(false);

    const { data, isLoading, isError, error } = useQuery({
        queryKey: ["admin", "student", studentId, "overview"],
        queryFn: () => adminService.studentOverview(studentId),
    });
    // Where the account is used from — the header's warning and the Devices tab share it.
    const access = useQuery({
        queryKey: studentAccessKey(studentId),
        queryFn: () => adminService.studentAccess(studentId),
        enabled: Boolean(data),
    });

    if (isLoading) return <DetailSkeleton />;

    if (isError || !data) {
        return (
            <div className="space-y-6">
                <BackButton href="/admin/students" label="All students" />
                <Card className="border-dashed">
                    <CardContent className="p-10 text-center text-muted-foreground">
                        {getApiErrorMessage(error, "Couldn't load this student.")}
                    </CardContent>
                </Card>
            </div>
        );
    }

    const { student, stats } = data;
    const openCourse = (id: string) => {
        setCourseId(id);
        setTab("courses");
    };

    const tabs = [
        { id: "overview" as const, label: "Overview" },
        { id: "courses" as const, label: "Courses", count: data.enrollments.length },
        { id: "assignments" as const, label: "Assignments", count: data.submissions.length },
        { id: "quizzes" as const, label: "Quizzes", count: data.quizAttempts.length },
        { id: "devices" as const, label: "Devices", count: access.data?.live.length },
        { id: "profile" as const, label: "Profile" },
        { id: "payments" as const, label: "Payments", count: data.orders.length },
        { id: "support" as const, label: "Support", count: data.support.length },
    ];

    return (
        <div className="space-y-6">
            <BackButton href="/admin/students" label="All students" />

            <StudentHero data={data} access={access.data} onEnroll={() => setEnrolling(true)} onDevices={() => setTab("devices")} />

            <Numbers stats={stats} />

            <DetailTabs tabs={tabs} value={tab} onChange={setTab} label="Student details" />

            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
                {tab === "overview" && <StudentOverviewTab studentId={studentId} data={data} onOpenCourse={openCourse} />}
                {tab === "courses" && (
                    <StudentCourses
                        studentId={studentId}
                        enrollments={data.enrollments}
                        courseId={courseId}
                        onCourse={setCourseId}
                    />
                )}
                {tab === "assignments" && (
                    <StudentSubmissions
                        submissions={data.submissions}
                        courses={data.enrollments.map(({ course }) => ({ id: course.id, title: course.title }))}
                        missed={stats.assignments.missed}
                    />
                )}
                {tab === "quizzes" && <StudentQuizzesTab studentId={studentId} courseId={courseId} onCourse={setCourseId} />}
                {tab === "devices" && <StudentDevicesTab studentId={studentId} studentName={student.name} />}
                {tab === "profile" && <StudentProfileTab data={data} />}
                {tab === "payments" && <StudentPayments orders={data.orders} paid={stats.paid} />}
                {tab === "support" && <StudentSupport visits={data.support} />}
            </div>

            <EnrollStudentModal
                open={enrolling}
                onOpenChange={setEnrolling}
                initialStudent={enrolling ? studentOption({ ...student, email: student.email ?? student.phone ?? "" }) : null}
            />
        </div>
    );
}

function StudentHero({
    data,
    access,
    onEnroll,
    onDevices,
}: {
    data: StudentOverview;
    access: StudentAccess | undefined;
    onEnroll: () => void;
    onDevices: () => void;
}) {
    const { student, stats, profile } = data;
    const actions = useStudentActions();
    const router = useRouter();
    const isActive = student.status === "ACTIVE";

    const copyId = async () => {
        if (!student.studentId) return;
        try {
            await navigator.clipboard.writeText(student.studentId);
            toast.success("Student ID copied.");
        } catch {
            toast.error("Couldn't copy — select it instead.");
        }
    };

    return (
        <Card className="overflow-hidden shadow-card">
            {/* A slim editor title bar, for decoration only: the heading is the name below. */}
            <div className="editor relative flex h-9 items-center overflow-hidden border-b border-editor-line px-6" aria-hidden>
                <span className="bg-grid absolute inset-0" />
                <p className="relative font-mono text-xs text-syn-comment">{"// "}Student profile</p>
            </div>

            <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:gap-7">
                <StudentPhoto name={student.name} image={student.image} completion={profile.completionPercent} />

                <div className="min-w-0 flex-1 space-y-3">
                    <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                            <h1 className="text-2xl font-bold wrap-break-word sm:text-3xl">{student.name}</h1>
                            <StatusPill kind="user" value={student.status} />
                            {!student.emailVerified && <Badge variant="warning">Email unverified</Badge>}
                            {access && access.risk.level !== "low" && (
                                <button
                                    type="button"
                                    onClick={onDevices}
                                    title="See where this account is used from"
                                    className={cn(
                                        "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 font-mono text-[0.7rem] font-medium leading-5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                        access.risk.level === "high" ? "bg-destructive/10 text-destructive-ink" : "bg-warning/10 text-warning-ink",
                                    )}
                                >
                                    <ShieldAlert className="size-3" aria-hidden />
                                    {access.risk.level === "high" ? "Possible account sharing" : "Sign-ins worth a look"}
                                </button>
                            )}
                        </div>

                        {student.studentId && (
                            <button
                                type="button"
                                onClick={() => void copyId()}
                                title="Copy student ID"
                                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/50 px-2 py-0.5 font-mono text-xs font-semibold tracking-wide transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                {student.studentId}
                                <Copy className="size-3 text-muted-foreground" aria-hidden />
                            </button>
                        )}
                    </div>

                    <p className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
                        {student.email && (
                            <Fact icon={Mail}>
                                <a href={`mailto:${student.email}`} className="truncate hover:text-foreground hover:underline">
                                    {student.email}
                                </a>
                            </Fact>
                        )}
                        {student.phone && (
                            <Fact icon={Phone}>
                                <a href={`tel:${student.phone}`} className="hover:text-foreground hover:underline">
                                    {student.phone}
                                </a>
                            </Fact>
                        )}
                        {student.whatsapp && <Fact icon={MessageCircle}>WhatsApp {student.whatsapp}</Fact>}
                        <Fact icon={CalendarDays}>Joined {formatDate(student.createdAt)}</Fact>
                        <Fact icon={Clock}>
                            {stats.lastActivityAt
                                ? `Last active ${formatDistanceToNow(new Date(stats.lastActivityAt), { addSuffix: true })}`
                                : "No learning activity yet"}
                        </Fact>
                        {access && (
                            <Fact icon={MonitorSmartphone}>
                                <button type="button" onClick={onDevices} className="hover:text-foreground hover:underline">
                                    Signed in on {access.live.length} of {access.maxDevices} devices
                                </button>
                            </Fact>
                        )}
                    </p>
                </div>
            </CardContent>

            {student.accountStatus !== "ACTIVE" && (
                <p className="flex items-start gap-2 border-t border-border bg-destructive/5 px-6 py-3 text-sm text-destructive">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    Their account is {student.accountStatus.toLowerCase()}, so they can&apos;t sign in anywhere —
                    whatever their learning status says.
                </p>
            )}

            {student.bio && (
                <p className="whitespace-pre-line border-t border-border px-6 py-4 text-sm text-muted-foreground wrap-break-word">
                    {student.bio}
                </p>
            )}

            {/* Everyday actions on the left. Block and Delete sit apart on the right,
                so a slip can't hit them in place of the button next to them. */}
            <div className="flex flex-wrap items-center gap-2 border-t border-border bg-surface/60 px-6 py-3">
                <Button size="sm" onClick={onEnroll} disabled={!isActive}>
                    <UserPlus /> Enrol in a course
                </Button>
                <Button asChild variant="outline" size="sm">
                    <Link href={`/admin/students/${student.id}/activity`}>
                        <Activity /> Activity
                    </Link>
                </Button>
                <Button variant="outline" size="sm" isLoading={actions.isResetting(student.id)} onClick={() => void actions.resetPassword(student)}>
                    <KeyRound /> Reset password
                </Button>

                <div className="flex flex-wrap gap-2 sm:ml-auto">
                    {isActive ? (
                        <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            isLoading={actions.isChangingStatus(student.id)}
                            onClick={() => void actions.block(student)}
                        >
                            <Ban /> Block
                        </Button>
                    ) : (
                        <Button
                            variant="outline"
                            size="sm"
                            isLoading={actions.isChangingStatus(student.id)}
                            onClick={() => actions.reactivate(student)}
                        >
                            <CheckCircle2 /> Reactivate
                        </Button>
                    )}
                    {actions.canDelete && (
                        <Button
                            variant="outline"
                            size="sm"
                            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            isLoading={actions.isDeleting(student.id)}
                            onClick={() => void actions.remove(student, () => router.replace("/admin/students"))}
                        >
                            <Trash2 /> Delete
                        </Button>
                    )}
                </div>
            </div>
        </Card>
    );
}

/**
 * Their photo in their profile's completion ring, with the percentage spelled
 * out underneath. A click on the photo opens it large. Initials stay as they
 * are, since there's nothing bigger to show.
 */
function StudentPhoto({ name, image, completion }: { name: string; image: string | null; completion: number }) {
    const [viewing, setViewing] = useState(false);

    const ring = (
        <ProgressRing value={completion} size={128} stroke={4} fillIn>
            <Avatar src={image} name={name} size={108} />
        </ProgressRing>
    );

    return (
        <div className="flex w-fit shrink-0 flex-col items-center gap-2">
            {image ? (
                <button
                    type="button"
                    onClick={() => setViewing(true)}
                    title="View photo"
                    aria-label={`View ${name}'s photo`}
                    className="group relative cursor-zoom-in rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                >
                    {ring}
                    {/* Covers the photo inside the ring, not the ring itself. */}
                    <span
                        className="pointer-events-none absolute inset-2.5 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                        aria-hidden
                    >
                        <ZoomIn className="size-6" />
                    </span>
                </button>
            ) : (
                ring
            )}
            <p className="whitespace-nowrap text-xs text-muted-foreground">
                Profile <span className="font-semibold tabular-nums text-foreground">{completion}%</span> complete
            </p>

            {image && <PhotoViewer src={image} alt={name} open={viewing} onOpenChange={setViewing} />}
        </div>
    );
}

function Fact({ icon: Icon, children }: { icon: typeof Mail; children: ReactNode }) {
    return (
        <span className="flex min-w-0 items-center gap-1.5">
            <Icon className="size-4 shrink-0" aria-hidden />
            {children}
        </span>
    );
}

/** The student's key figures on one hairline-divided strip. */
function Numbers({ stats }: { stats: StudentOverview["stats"] }) {
    const cells: { label: string; value: ReactNode; hint: string }[] = [
        {
            label: "Courses",
            value: stats.courses.total,
            hint: `${stats.courses.active} active · ${stats.courses.completed} done`,
        },
        {
            label: "Avg. progress",
            value: stats.averageProgress === null ? "—" : `${stats.averageProgress}%`,
            hint: "across their courses",
        },
        { label: "Lessons done", value: stats.lessonsCompleted.toLocaleString(), hint: "completed lessons" },
        {
            label: "Assignment marks",
            value: percentLabel(stats.assignments.averagePercent),
            hint: `${stats.assignments.marked} marked · ${stats.assignments.awaitingReview} waiting${stats.assignments.missed ? ` · ${stats.assignments.missed} missed` : ""}`,
        },
        {
            label: "Quiz average",
            value: percentLabel(stats.quizzes.averagePercent),
            hint: `${stats.quizzes.attempts} ${stats.quizzes.attempts === 1 ? "attempt" : "attempts"}`,
        },
        { label: "XP", value: stats.xp.toLocaleString(), hint: "earned in all" },
        { label: "Certificates", value: stats.certificates, hint: "issued and valid" },
        { label: "Paid", value: formatBDT(stats.paid), hint: `${stats.support.visits} support ${stats.support.visits === 1 ? "visit" : "visits"}` },
    ];

    return (
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-border bg-border shadow-card sm:grid-cols-4 2xl:grid-cols-8">
            {cells.map((cell) => (
                <div key={cell.label} className="min-w-0 bg-card px-4 py-4">
                    <dt className="truncate text-[11px] font-semibold font-mono uppercase tracking-wider text-muted-foreground">{cell.label}</dt>
                    <dd className="mt-1.5 truncate text-2xl font-bold tabular-nums leading-none">{cell.value}</dd>
                    <dd className="mt-1.5 truncate text-xs text-muted-foreground" title={cell.hint}>{cell.hint}</dd>
                </div>
            ))}
        </dl>
    );
}

function DetailSkeleton() {
    return (
        <div className="space-y-6" aria-busy>
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-60 rounded-card" />
            <Skeleton className="h-24 rounded-card" />
            <Skeleton className="h-10 w-full max-w-xl" />
            <Skeleton className="h-80 rounded-card" />
        </div>
    );
}
