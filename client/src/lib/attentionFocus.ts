/** No input for this long and the tab counts as unattended. */
const IDLE_AFTER_MS = 5 * 60_000;

const INPUT_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * React Query's idea of "focused", for `focusManager.setEventListener`: the
 * tab is visible *and* someone has touched it in the last five minutes.
 * Polling (`refetchInterval`) only fires while focused, so a tab left open on
 * a desk overnight stops asking the API, and the database behind it can go to
 * sleep. Neon counts every minute it's awake against the plan, and a single
 * forgotten tab polling every minute kept it awake all night. Any input brings
 * polling back. A query that must keep going while someone waits without
 * touching the page (a support queue) sets `refetchIntervalInBackground`.
 */
export const watchAttention = (setFocused: (focused?: boolean) => void) => {
    let lastInput = Date.now();
    let focused = document.visibilityState !== "hidden";
    setFocused(focused);

    const update = () => {
        const next = document.visibilityState !== "hidden" && Date.now() - lastInput < IDLE_AFTER_MS;
        if (next === focused) return;
        focused = next;
        setFocused(next);
    };
    const onInput = () => {
        lastInput = Date.now();
        if (!focused) update();
    };
    const onVisibility = () => {
        if (document.visibilityState !== "hidden") lastInput = Date.now();
        update();
    };

    for (const event of INPUT_EVENTS) window.addEventListener(event, onInput, { capture: true, passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(update, 30_000);

    return () => {
        for (const event of INPUT_EVENTS) window.removeEventListener(event, onInput, { capture: true });
        document.removeEventListener("visibilitychange", onVisibility);
        window.clearInterval(timer);
    };
};
