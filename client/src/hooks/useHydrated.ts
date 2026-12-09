"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False in the prebuilt HTML and while it comes to life, true once the page's JavaScript is running it. */
export const useHydrated = () =>
    useSyncExternalStore(
        noop,
        () => true,
        () => false,
    );
