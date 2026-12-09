"use client";

import { Button, type ButtonProps } from "@/components/ui/button";
import { useHydrated } from "@/hooks/useHydrated";
import { cn } from "@/lib/utils";

/**
 * The submit button of a credential form.
 *
 * Those forms are in the prebuilt HTML, so they are on screen a moment before
 * the JavaScript that sends them. Pressed in that moment, the browser would
 * send the form by itself: a GET with every field — the password too — in the
 * address bar, the history and the server's logs. So the button holds off
 * until the page is live. A disabled default button also stops Enter from
 * submitting, and it keeps its normal look while it waits — usually a
 * fraction of a second.
 */
export function AuthSubmitButton({ disabled, className, ...props }: Omit<ButtonProps, "type">) {
    const hydrated = useHydrated();
    return <Button type="submit" disabled={disabled || !hydrated} className={cn(!hydrated && "disabled:opacity-100", className)} {...props} />;
}
