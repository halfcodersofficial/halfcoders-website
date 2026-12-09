"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { readNextParam } from "@/hooks/useSearchParam";
import { sessionQueryOptions } from "@/hooks/useSession";
import { resolveLandingPath } from "@/lib/access";

/**
 * The credential screens, for people who don't have a session yet.
 *
 * Someone already signed in has no business on `/login` — leaving it reachable
 * meant an admin could sign in as themselves twice and, worse, that the back
 * button after signing in landed on a form that would just do it again. They go
 * to wherever they belong instead, honouring `?next=` when their role can
 * actually open it.
 *
 * The form is in the page from the first byte: nearly everyone here is a guest,
 * and they shouldn't wait on the API — and a database that may be asleep — to
 * see it. The session check runs alongside, and only someone it finds signed in
 * has the form swapped for a placeholder while they're sent on.
 *
 * Only people who *arrive* signed in are sent on. So this goes by the answer to
 * the check that was out when the screen opened, not by whatever the cache says
 * later: a sign-in on this screen cancels that check, seeds the cache itself
 * and goes through the hand-off screen (`/redirecting`), which leaping straight
 * to the destination here would skip.
 */
export default function GuestOnly({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const queryClient = useQueryClient();
    const [leaving, setLeaving] = useState(false);

    useEffect(() => {
        let live = true;
        queryClient
            .ensureQueryData(sessionQueryOptions)
            .then((user) => {
                if (!live || !user) return;
                setLeaving(true);
                router.replace(resolveLandingPath(readNextParam(), user.role));
            })
            // Signed in but barred, or a sign-in here cancelled the check: the form stays.
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [queryClient, router]);

    if (leaving) return <Skeleton className="h-80" />;

    return <>{children}</>;
}
