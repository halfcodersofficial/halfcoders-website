"use client";

import { useCallback, useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
};

const notYet = () => undefined;

/** A query parameter in the address bar right now — for code that runs after a click or a request, not during render. */
export const readSearchParam = (name: string) => new URLSearchParams(window.location.search).get(name);

/**
 * A query parameter, without `useSearchParams`.
 *
 * That hook makes a statically built page print only its Suspense fallback on
 * the server, so the account screens arrived as grey blocks and only appeared
 * once the JavaScript had run. This reads the address bar instead.
 *
 * `undefined` while the page is still the prebuilt HTML (and during the render
 * that brings it to life), then the value, or `null` when it isn't there. Keep
 * the two apart where a missing value means something: "not read yet" is not
 * "absent".
 */
export function useSearchParam(name: string): string | null | undefined {
    const read = useCallback(() => readSearchParam(name), [name]);
    return useSyncExternalStore(subscribe, read, notYet);
}

/** The `?next=` return path, or null — before the page is live as well. */
export const useNextParam = () => useSearchParam("next") ?? null;

export const readNextParam = () => readSearchParam("next");
