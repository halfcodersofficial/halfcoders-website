"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BRAND_NAME } from "@/lib/brand";
import {
    cleanupDevToolsProtection,
    initDevToolsProtection,
    isDevToolsBlocked,
    subscribeDevToolsProtection,
} from "@/lib/security/devtoolsProtection";

/**
 * Wraps the application tree and initializes DevTools protection on mount.
 * When DevTools are detected, children are completely unmounted and replaced
 * with a branded lock screen — so hiding elements via Brave Shields or
 * editing the DOM cannot expose live page content or video embeds.
 */
export default function DevToolsGuard({ children }: { children: ReactNode }) {
    const [blocked, setBlocked] = useState(false);

    useEffect(() => {
        const unsubscribe = subscribeDevToolsProtection((next) => {
            setBlocked(next);
        });
        initDevToolsProtection();
        if (isDevToolsBlocked()) {
            setBlocked(true);
        }
        return () => {
            unsubscribe();
            cleanupDevToolsProtection();
        };
    }, []);

    if (blocked) {
        return (
            <main
                role="alert"
                style={{
                    position: "fixed",
                    inset: 0,
                    zIndex: 2147483647,
                    background: "radial-gradient(circle at top, #2d1466 0%, #160a33 60%, #0d061f 100%)",
                    color: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "2rem",
                    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
                }}
            >
                <div
                    style={{
                        textAlign: "center",
                        maxWidth: "460px",
                        width: "100%",
                        padding: "2.25rem 1.75rem",
                        borderRadius: "1rem",
                        background: "rgba(255, 255, 255, 0.05)",
                        border: "1px solid rgba(167, 139, 250, 0.25)",
                        boxShadow: "0 24px 64px rgba(0, 0, 0, 0.45)",
                    }}
                >
                    <div
                        aria-hidden="true"
                        style={{
                            width: "3.75rem",
                            height: "3.75rem",
                            margin: "0 auto 1.25rem",
                            borderRadius: "9999px",
                            background: "rgba(248, 113, 113, 0.14)",
                            border: "1px solid rgba(248, 113, 113, 0.35)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: "1.75rem",
                        }}
                    >
                        🛡️
                    </div>
                    <h1
                        style={{
                            margin: "0 0 0.75rem",
                            fontSize: "1.5rem",
                            fontWeight: 800,
                            color: "#f87171",
                            letterSpacing: "-0.01em",
                        }}
                    >
                        Developer Tools Detected
                    </h1>
                    <p
                        style={{
                            margin: "0 0 1.75rem",
                            fontSize: "0.95rem",
                            lineHeight: 1.65,
                            color: "#cbd5e1",
                        }}
                    >
                        For security reasons, {BRAND_NAME} does not allow Developer Tools to be open.
                        Please close Developer Tools and reload the page to continue.
                    </p>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        style={{
                            cursor: "pointer",
                            border: "none",
                            borderRadius: "0.75rem",
                            background: "#7432f0",
                            color: "#ffffff",
                            fontWeight: 700,
                            fontSize: "0.9rem",
                            padding: "0.75rem 1.75rem",
                            boxShadow: "0 8px 24px rgba(116, 50, 240, 0.4)",
                        }}
                    >
                        Close DevTools &amp; Reload
                    </button>
                </div>
            </main>
        );
    }

    return <>{children}</>;
}
