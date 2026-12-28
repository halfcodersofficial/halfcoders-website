/**
 * Hardened DevTools protection for Half Coders.
 *
 * Enabled by default in production builds (see lib/envConfig.ts); set
 * NEXT_PUBLIC_ENABLE_DEVTOOLS_PROTECTION=false only for a debug build.
 * In local dev it stays off unless explicitly set to "true".
 *
 * Layers:
 *  1. Early inline script (DEVTOOLS_EARLY_GUARD_SCRIPT) registered before hydration.
 *  2. Layout-independent shortcut blocking using both e.code and e.key
 *     (covers macOS Cmd+Option dead keys and Bangla/non-Latin layouts).
 *  3. Capture-phase contextmenu, dragstart, copy/cut (outside inputs) and
 *     user-select suppression.
 *  4. Multi-layer desktop detection:
 *     - Dynamic main-thread `debugger` probe (fresh Function each tick so
 *       "Never pause here" cannot permanently bypass it).
 *     - Dedicated Web Worker `debugger` probe (fresh Function each tick).
 *     - Chromium/Brave `console.table` vs `console.log` timing differential
 *       (detects open DevTools even when breakpoints are deactivated with Ctrl+F8).
 *     - Non-Chromium (Firefox/Safari) RegExp toString + Image id getter probes.
 *     - Bottom-docked resize delta trigger (ignores zoom and window resizes).
 *  5. Sticky lockout: once tripped, media/iframes are paused & blanked and
 *     subscribers (DevToolsGuard) unmount the application tree so Brave
 *     Shields "Block element" cannot reveal live DOM beneath an overlay.
 */
import { BRAND_NAME, SITE_DOMAIN } from "@/lib/brand";
import envConfig from "@/lib/envConfig";

type Listener = (blocked: boolean) => void;

const noop = () => {};

// Capture native APIs at module load — before overrideConsole() silences console.
const nativeConsole = {
    debug: typeof console !== "undefined" && typeof console.debug === "function" ? console.debug.bind(console) : noop,
    log: typeof console !== "undefined" && typeof console.log === "function" ? console.log.bind(console) : noop,
    warn: typeof console !== "undefined" && typeof console.warn === "function" ? console.warn.bind(console) : noop,
    table: typeof console !== "undefined" && typeof console.table === "function" ? console.table.bind(console) : noop,
    clear: typeof console !== "undefined" && typeof console.clear === "function" ? console.clear.bind(console) : noop,
};

const NativeFunction = Function;
const nativeNow =
    typeof performance !== "undefined" && typeof performance.now === "function"
        ? performance.now.bind(performance)
        : () => Date.now();

// ─── Module State ───────────────────────────────────────────────────────────

let devtoolsOpen = false;
let cleanupFn: (() => void) | null = null;
let stopProbesFn: (() => void) | null = null;

const subscribers = new Set<Listener>();

let fallbackHost: HTMLDivElement | null = null;
let fallbackObserver: MutationObserver | null = null;
let fallbackAttrName = "";

let visibilityEpoch = 0;
let lastVisibilityChangeAt = 0;
let probeSeq = 0;
let consecutiveTableHits = 0;
let evalAvailable: boolean | null = null;
let webglDesktopGpu: boolean | null = null;
let confirmTimer: ReturnType<typeof setTimeout> | undefined;

// Pre-allocated payload for the Chromium console.table vs console.log probe.
// 50 rows sharing one 500-key object = 25,000 cells for DevTools to render
// with minimal memory overhead.
let tableProbeRows: Record<string, string>[] | null = null;

function getTableProbeRows(): Record<string, string>[] {
    if (tableProbeRows) return tableProbeRows;
    const row: Record<string, string> = {};
    for (let i = 0; i < 500; i++) {
        row[`c${i}`] = `${i}`;
    }
    const rows: Record<string, string>[] = [];
    for (let r = 0; r < 50; r++) {
        rows.push(row);
    }
    tableProbeRows = rows;
    return rows;
}

// ─── Device & Crawler Detection ─────────────────────────────────────────────

const DESKTOP_GPU_RE =
    /NVIDIA|GeForce|RTX|GTX|Quadro|Radeon|AMD |Direct3D|D3D11|D3D9|Intel\(R\)|Intel.*Graphics|Mesa|llvmpipe|SwiftShader|Apple M[1-9]/i;

function hasDesktopWebGLRenderer(): boolean {
    if (webglDesktopGpu !== null) return webglDesktopGpu;
    if (typeof document === "undefined") {
        webglDesktopGpu = false;
        return false;
    }
    let gl: WebGLRenderingContext | null = null;
    try {
        const canvas = document.createElement("canvas");
        gl = (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
        if (!gl) {
            webglDesktopGpu = false;
            return false;
        }
        const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
        const renderer = String(
            debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        );
        webglDesktopGpu = DESKTOP_GPU_RE.test(renderer);
    } catch {
        webglDesktopGpu = false;
    } finally {
        try {
            gl?.getExtension("WEBGL_lose_context")?.loseContext();
        } catch {
            // Ignore context cleanup errors
        }
    }
    return webglDesktopGpu;
}

// Detects when a desktop browser's DevTools Device Toolbar is emulating a
// phone or tablet (e.g. Brave/Chrome "Dimensions: iPhone 16").
function isEmulatedMobileDevice(): boolean {
    if (typeof navigator === "undefined" || typeof window === "undefined") return false;
    const ua = navigator.userAgent;
    const isMobileUA = /Android|iPhone|iPad|iPod|Mobi/i.test(ua);
    if (!isMobileUA) return false;

    // 1. Real iOS browsers run WebKit/JSC where Error.captureStackTrace is absent.
    const hasV8StackCapture =
        typeof (Error as unknown as { captureStackTrace?: unknown }).captureStackTrace === "function";
    if (/iPhone|iPad|iPod/i.test(ua) && hasV8StackCapture) return true;

    // 2. Real mobile browsers never expose a desktop GPU renderer via WebGL.
    if (hasDesktopWebGLRenderer()) return true;

    // 3. Real mobile browsers never have a large desktop outer/inner chrome gap.
    if (
        window.outerWidth > 0 &&
        window.outerHeight > 0 &&
        (window.outerWidth - window.innerWidth > 180 || window.outerHeight - window.innerHeight > 260)
    ) {
        return true;
    }

    return false;
}

// DevTools detection targets desktop browsers only. On real phones/tablets,
// remote DevTools requires a plugged-in computer, while mobile CPU jank and
// in-app browsers (Facebook, Messenger) can cause false positives on timing or
// console probes. Touch as the primary pointer distinguishes real phones and
// tablets (including iPadOS and mobile "desktop site" mode) from touch laptops
// and DevTools Responsive/Device emulation.
function isMobileDevice(): boolean {
    if (typeof navigator === "undefined" || typeof window === "undefined") return false;
    if (isEmulatedMobileDevice()) return false;
    const ua = navigator.userAgent;
    // Never classify Windows desktop UA as mobile (prevents DevTools Responsive mode bypass).
    if (/Windows NT/i.test(ua)) return false;
    const isTouch = navigator.maxTouchPoints > 0 || "ontouchstart" in window;
    const isMobileUA = /Android|iPhone|iPad|iPod|Mobi/i.test(ua);
    const hasDesktopChromeGap = window.outerWidth > 0 && window.outerWidth - window.innerWidth > 180;
    const isAppleDesktopMode = /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1 && !hasDesktopChromeGap;
    const touchIsMainPointer = (window.matchMedia?.("(pointer: coarse)").matches ?? false) && !hasDesktopChromeGap;
    return isTouch && (isMobileUA || isAppleDesktopMode || touchIsMainPointer);
}

// Zoom-invariant estimate of extra horizontal/vertical browser chrome beyond
// normal toolbars (cancels browser zoom 50%-300% and OS DPI scaling).
function getDockedPanelDeficit(): { extraW: number; extraH: number } {
    const { outerWidth: outerW, outerHeight: outerH, innerWidth: innerW, innerHeight: innerH } = window;
    if (!outerW || !outerH || !innerW || !innerH) return { extraW: 0, extraH: 0 };
    const estZoomFromH = Math.max(0.25, (outerH - 115) / innerH);
    const estZoomFromW = Math.max(0.25, outerW / innerW);
    return {
        extraW: outerW - innerW * estZoomFromH,
        extraH: outerH - 115 - innerH * estZoomFromW,
    };
}

function hasDockedPanelHint(): boolean {
    const { extraW, extraH } = getDockedPanelDeficit();
    return extraW >= 240 || (window.outerHeight >= 500 && extraH >= 200);
}

const CRAWLER_UA_SOURCE =
    "Googlebot|Google-InspectionTool|AdsBot-Google|Storebot-Google|Chrome-Lighthouse|PageSpeed|PTST|bingbot|BingPreview|Applebot|YandexBot|DuckDuckBot|Baiduspider|HeadlessChrome";
const CRAWLER_UA = new RegExp(CRAWLER_UA_SOURCE, "i");

function isCrawler(): boolean {
    return typeof navigator !== "undefined" && CRAWLER_UA.test(navigator.userAgent);
}

function isChromiumDesktop(): boolean {
    if (typeof window === "undefined" || typeof navigator === "undefined") return false;
    return "chrome" in window || /Chrome|Chromium|Edg|Brave|OPR/i.test(navigator.userAgent);
}

// ─── Self-XSS Warning Banner ────────────────────────────────────────────────

function printSecurityBanner() {
    nativeConsole.log(
        "%c🛡️ Security Warning",
        "color: #f87171; font-size: 2rem; font-weight: 900; text-shadow: 1px 1px 2px rgba(0,0,0,0.3);",
    );
    nativeConsole.warn(
        "%c⚠️ Stop! This browser feature is intended for developers only.\n\n" +
            "If someone told you to copy-paste something here, " +
            "it is a scam and will give them access to your account.\n\n" +
            "This console is monitored for security purposes.",
        "color: #fbbf24; font-size: 1rem; font-weight: 700; line-height: 1.6;",
    );
    nativeConsole.log(
        `%c${BRAND_NAME} — ${SITE_DOMAIN}`,
        "color: #7c2cf6; font-size: 0.85rem; font-weight: 600;",
    );
}

// ─── Lockout Handling ───────────────────────────────────────────────────────

function neutralizeActiveMedia() {
    if (typeof document === "undefined") return;
    document.querySelectorAll("video, audio").forEach((el) => {
        const media = el as HTMLMediaElement;
        try {
            media.pause();
            media.muted = true;
            if (media.src) {
                media.removeAttribute("src");
                media.load();
            }
        } catch {
            // Ignore restricted media elements
        }
    });
    document.querySelectorAll("iframe").forEach((frame) => {
        try {
            frame.setAttribute("src", "about:blank");
            frame.style.visibility = "hidden";
        } catch {
            // Ignore cross-origin frame restrictions
        }
    });
}

function removeFallbackLock() {
    fallbackObserver?.disconnect();
    fallbackObserver = null;
    if (fallbackHost) {
        fallbackHost.remove();
        fallbackHost = null;
    }
    fallbackAttrName = "";
}

function mountFallbackLock() {
    if (fallbackHost || typeof document === "undefined" || !document.body) return;

    const token = Math.random().toString(36).slice(2, 10);
    fallbackAttrName = `data-hc-${token}`;

    const host = document.createElement("div");
    host.setAttribute(fallbackAttrName, "1");
    host.style.cssText =
        "all:initial;position:fixed;inset:0;z-index:2147483647;display:block;width:100vw;height:100vh;";

    const shadow = host.attachShadow({ mode: "closed" });
    const wrapper = document.createElement("div");
    wrapper.style.cssText = [
        "position:fixed",
        "inset:0",
        "z-index:2147483647",
        "background:rgba(26,13,61,0.98)",
        "color:#f8fafc",
        "display:flex",
        "align-items:center",
        "justify-content:center",
        "font-family:system-ui,-apple-system,sans-serif",
        "padding:24px",
        "text-align:center",
    ].join(";");

    wrapper.innerHTML = `
        <div style="max-width:460px;">
            <h2 style="margin:0 0 12px;font-size:1.5rem;font-weight:800;color:#f87171;">
                Developer Tools Detected
            </h2>
            <p style="margin:0 0 20px;font-size:0.95rem;line-height:1.6;color:#cbd5e1;">
                For security reasons, ${BRAND_NAME} does not allow Developer Tools to stay open.
                Please close Developer Tools and reload to continue.
            </p>
            <button type="button" style="cursor:pointer;border:0;border-radius:12px;background:#7432f0;color:#fff;font-weight:700;font-size:0.9rem;padding:10px 22px;">
                Close DevTools &amp; Reload
            </button>
        </div>
    `;
    const btn = wrapper.querySelector("button");
    btn?.addEventListener("click", () => window.location.reload());

    shadow.appendChild(wrapper);
    document.body.appendChild(host);
    fallbackHost = host;

    fallbackObserver?.disconnect();
    fallbackObserver = new MutationObserver(() => {
        if (!devtoolsOpen || !fallbackHost || subscribers.size > 0) return;
        if (!document.body.contains(fallbackHost)) {
            document.body.appendChild(fallbackHost);
        }
        fallbackHost.style.display = "block";
        fallbackHost.style.visibility = "visible";
    });
    fallbackObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "class", "hidden"],
    });
}

function notifySubscribers() {
    subscribers.forEach((listener) => {
        try {
            listener(devtoolsOpen);
        } catch {
            // Keep notifying remaining listeners
        }
    });
}

function tripLockout() {
    if (devtoolsOpen) return;
    devtoolsOpen = true;

    // Stop active probes so the locked screen stays responsive for reload.
    stopProbesFn?.();
    stopProbesFn = null;

    neutralizeActiveMedia();
    nativeConsole.clear();
    printSecurityBanner();

    if (subscribers.size > 0) {
        removeFallbackLock();
        notifySubscribers();
    } else {
        mountFallbackLock();
    }
}

// ─── Detection Probes ───────────────────────────────────────────────────────

function canUseDynamicFunction(): boolean {
    if (evalAvailable !== null) return evalAvailable;
    try {
        new NativeFunction("return 0;");
        evalAvailable = true;
    } catch {
        evalAvailable = false;
    }
    return evalAvailable;
}

// Dynamic main-thread `debugger` probe: creates a fresh Function with a unique
// comment on every tick so V8 assigns a new script ID, defeating Brave/Chrome's
// "Never pause here" breakpoint suppression.
function checkDevToolsByDebugger(): boolean {
    if (document.hidden || !canUseDynamicFunction()) return false;
    const epoch = visibilityEpoch;
    let fn: () => void;
    try {
        fn = new NativeFunction(`/*${++probeSeq}*/debugger`) as () => void;
    } catch {
        evalAvailable = false;
        return false;
    }
    const start = nativeNow();
    fn();
    const elapsed = nativeNow() - start;
    if (document.hidden || epoch !== visibilityEpoch) return false;
    return elapsed > 90;
}

// Chromium/Brave differential probe: console.table formats tables dramatically
// slower than console.log when DevTools console is open — even if breakpoints
// are deactivated via Ctrl+F8. Accounts for Brave's ~1ms performance.now()
// coarsening and uses docked-panel geometry for fast single-tick corroboration.
function checkDevToolsByTable(): boolean {
    if (document.hidden || !isChromiumDesktop()) return false;
    const rows = getTableProbeRows();
    const epoch = visibilityEpoch;

    const logStart = nativeNow();
    nativeConsole.log(rows);
    const logMs = nativeNow() - logStart;

    const tableStart = nativeNow();
    nativeConsole.table(rows);
    const tableMs = nativeNow() - tableStart;

    nativeConsole.clear();

    if (document.hidden || epoch !== visibilityEpoch) {
        consecutiveTableHits = 0;
        return false;
    }

    const baseline = Math.max(logMs, 0.5);

    // Fast path: corroborated by docked DevTools panel geometry (avoids false
    // positives from Brave Split View or Side Panel when DevTools is closed).
    if (hasDockedPanelHint() && tableMs > 4 && tableMs > baseline * 3) {
        consecutiveTableHits = 0;
        return true;
    }

    // Standalone path: catches undocked DevTools even with Ctrl+F8 active.
    if (tableMs > 8 && tableMs > baseline * 4) {
        consecutiveTableHits += 1;
        if (consecutiveTableHits >= 2) {
            return true;
        }
        if (confirmTimer === undefined && !devtoolsOpen) {
            confirmTimer = setTimeout(() => {
                confirmTimer = undefined;
                checkDevTools();
            }, 120);
        }
    } else {
        consecutiveTableHits = 0;
    }
    return false;
}

// Non-Chromium (Firefox / Safari) console getter probes.
function checkDevToolsByGetters(): boolean {
    if (document.hidden || isChromiumDesktop()) return false;

    let hit = false;
    const re = /./;
    re.toString = () => {
        hit = true;
        return "";
    };
    nativeConsole.debug(re);
    if (hit) return true;

    const img = new Image();
    Object.defineProperty(img, "id", {
        get() {
            hit = true;
            return "";
        },
    });
    nativeConsole.debug(img);
    return hit;
}

function checkDevTools() {
    if (devtoolsOpen || document.hidden) return;

    if (isEmulatedMobileDevice()) {
        tripLockout();
        return;
    }

    // Bottom-docked DevTools panel: no desktop browser has a 260px+ bottom bar.
    if (!isMobileDevice()) {
        const { extraH } = getDockedPanelDeficit();
        if (window.outerHeight >= 500 && extraH >= 260) {
            tripLockout();
            return;
        }
    }

    if (checkDevToolsByDebugger()) {
        tripLockout();
        return;
    }

    if (isChromiumDesktop()) {
        if (checkDevToolsByTable()) {
            tripLockout();
        }
    } else if (checkDevToolsByGetters()) {
        tripLockout();
    }
}

// Dedicated Web Worker `debugger` probe runs on a separate thread so it still
// catches Brave/Chromium DevTools even when main-thread timing is busy.
function createDebuggerWorker(): { worker: Worker; url: string } | null {
    if (typeof Worker === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined") {
        return null;
    }
    if (!canUseDynamicFunction()) return null;

    const code = `
        var n = 0;
        setInterval(function () {
            try {
                var fn = new Function("/*" + (++n) + "*/debugger");
                var t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
                fn();
                var t1 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
                var dt = t1 - t0;
                if (dt > 90) postMessage({ t: dt });
            } catch (e) {}
        }, 450);
    `;

    try {
        const blob = new Blob([code], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        const worker = new Worker(url);
        return { worker, url };
    } catch {
        return null;
    }
}

// ─── Layout-Independent Input Blocking ──────────────────────────────────────

const SHIFT_DEV_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyK", "KeyE", "KeyM", "KeyS"]);
const SHIFT_DEV_KEYS = new Set(["i", "j", "c", "k", "e", "m", "s"]);
const ALT_DEV_CODES = new Set(["KeyI", "KeyJ", "KeyC", "KeyU", "KeyK", "KeyE"]);
const ALT_DEV_KEYS = new Set(["i", "j", "c", "u", "k", "e"]);

function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return target.closest("input, textarea, [contenteditable='true']") !== null;
}

function stopEvent(e: Event): false {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === "function") {
        e.stopImmediatePropagation();
    }
    return false;
}

function blockShortcuts(e: KeyboardEvent) {
    const code = e.code || "";
    const key = (e.key || "").toLowerCase();

    // F12 (handled on both keydown and keyup)
    if (code === "F12" || e.key === "F12" || e.keyCode === 123) {
        return stopEvent(e);
    }

    if (e.type === "keyup") return;

    // Hardware ContextMenu key or Shift+F10
    if (
        code === "ContextMenu" ||
        e.key === "ContextMenu" ||
        (e.shiftKey && (code === "F10" || e.key === "F10"))
    ) {
        return stopEvent(e);
    }

    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    if (!ctrlOrMeta) return;

    // Ctrl/Cmd + Shift + I/J/C/K/E/M/S (intentionally leaves Z/Redo allowed)
    if (e.shiftKey && (SHIFT_DEV_CODES.has(code) || SHIFT_DEV_KEYS.has(key))) {
        return stopEvent(e);
    }

    // Ctrl/Cmd + Alt/Option + I/J/C/U/K/E (macOS dead-key safe via e.code)
    if (e.altKey && (ALT_DEV_CODES.has(code) || ALT_DEV_KEYS.has(key))) {
        return stopEvent(e);
    }

    // Ctrl/Cmd + U (View source) or Ctrl/Cmd + S (Save page as)
    if (!e.shiftKey && !e.altKey && (code === "KeyU" || key === "u" || code === "KeyS" || key === "s")) {
        return stopEvent(e);
    }
}

function blockContextMenu(e: MouseEvent) {
    return stopEvent(e);
}

function blockCopyCut(e: ClipboardEvent) {
    if (isEditableTarget(e.target)) return;
    return stopEvent(e);
}

function blockDragStart(e: DragEvent) {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.getAttribute("draggable") === "true")) return;
    e.preventDefault();
}

// ─── Console Override ───────────────────────────────────────────────────────

function overrideConsole() {
    printSecurityBanner();

    const methods: (keyof Console)[] = [
        "log", "warn", "error", "debug", "info", "table", "trace",
        "dir", "dirxml", "group", "groupCollapsed", "groupEnd",
        "count", "countReset", "time", "timeLog", "timeEnd",
        "profile", "profileEnd",
    ];

    for (const method of methods) {
        try {
            (console as unknown as Record<string, unknown>)[method] = noop;
        } catch {
            // Some console methods may be non-configurable in certain browsers
        }
    }
}

// ─── Text Selection Blocking ────────────────────────────────────────────────

const SELECTION_STYLE_ID = "hc-selection-guard";

function blockTextSelection() {
    if (typeof document === "undefined" || !document.body) return;
    document.body.style.userSelect = "none";
    document.body.style.webkitUserSelect = "none";

    if (document.getElementById(SELECTION_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = SELECTION_STYLE_ID;
    style.textContent = `
        input, textarea, [contenteditable="true"] {
            user-select: text !important;
            -webkit-user-select: text !important;
        }
    `;
    document.head.appendChild(style);
}

function restoreTextSelection() {
    if (typeof document === "undefined") return;
    if (document.body) {
        document.body.style.userSelect = "";
        document.body.style.webkitUserSelect = "";
    }
    document.getElementById(SELECTION_STYLE_ID)?.remove();
}

// ─── Early Pre-Hydration Inline Script ──────────────────────────────────────

/**
 * Compact inline script injected at the start of <body> when protection is
 * enabled so right-click, drag and DevTools shortcuts are blocked before React
 * hydrates. Matches the layout-independent rules in blockShortcuts().
 */
export const DEVTOOLS_EARLY_GUARD_SCRIPT = `(function(){try{if(/${CRAWLER_UA_SOURCE}/i.test(navigator.userAgent))return;var stop=function(e){e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();return false;};var sc={KeyI:1,KeyJ:1,KeyC:1,KeyK:1,KeyE:1,KeyM:1,KeyS:1},sk={i:1,j:1,c:1,k:1,e:1,m:1,s:1},ac={KeyI:1,KeyJ:1,KeyC:1,KeyU:1,KeyK:1,KeyE:1},ak={i:1,j:1,c:1,u:1,k:1,e:1};var onKey=function(e){var c=e.code||"",k=(e.key||"").toLowerCase();if(c==="F12"||e.key==="F12"||e.keyCode===123)return stop(e);if(e.type==="keyup")return;if(c==="ContextMenu"||e.key==="ContextMenu"||(e.shiftKey&&(c==="F10"||e.key==="F10")))return stop(e);if(!(e.ctrlKey||e.metaKey))return;if(e.shiftKey&&(sc[c]||sk[k]))return stop(e);if(e.altKey&&(ac[c]||ak[k]))return stop(e);if(!e.shiftKey&&!e.altKey&&(c==="KeyU"||k==="u"||c==="KeyS"||k==="s"))return stop(e);};window.addEventListener("keydown",onKey,true);window.addEventListener("keyup",onKey,true);window.addEventListener("contextmenu",stop,true);window.addEventListener("dragstart",function(e){var t=e.target;if(t&&t.tagName!=="INPUT"&&!(t.getAttribute&&t.getAttribute("draggable")==="true"))e.preventDefault();},true);}catch(_){}})();`;

// ─── Public API ─────────────────────────────────────────────────────────────

export function isDevToolsBlocked(): boolean {
    return devtoolsOpen;
}

export function subscribeDevToolsProtection(listener: Listener): () => void {
    subscribers.add(listener);
    if (devtoolsOpen) {
        removeFallbackLock();
        listener(true);
    }
    return () => {
        subscribers.delete(listener);
    };
}

export function initDevToolsProtection() {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (!envConfig.devtoolsProtection || isCrawler()) return;
    if (cleanupFn) return;

    overrideConsole();

    // Capture phase on window intercepts before page listeners and early script.
    window.addEventListener("keydown", blockShortcuts, true);
    window.addEventListener("keyup", blockShortcuts, true);
    window.addEventListener("contextmenu", blockContextMenu, true);
    window.addEventListener("copy", blockCopyCut, true);
    window.addEventListener("cut", blockCopyCut, true);
    window.addEventListener("dragstart", blockDragStart, true);

    blockTextSelection();

    const watching = !isMobileDevice();
    let interval: ReturnType<typeof setInterval> | undefined;
    let workerBundle: { worker: Worker; url: string } | null = null;
    let handleResize: (() => void) | null = null;
    let handleVisibility: (() => void) | null = null;

    const stopProbes = () => {
        if (interval !== undefined) {
            clearInterval(interval);
            interval = undefined;
        }
        if (confirmTimer !== undefined) {
            clearTimeout(confirmTimer);
            confirmTimer = undefined;
        }
        if (workerBundle) {
            workerBundle.worker.terminate();
            URL.revokeObjectURL(workerBundle.url);
            workerBundle = null;
        }
        if (handleResize) {
            window.removeEventListener("resize", handleResize);
            handleResize = null;
        }
        if (handleVisibility) {
            document.removeEventListener("visibilitychange", handleVisibility);
            handleVisibility = null;
        }
    };

    if (isEmulatedMobileDevice()) {
        tripLockout();
    } else if (watching && !devtoolsOpen) {
        let prevMetrics = {
            outerW: window.outerWidth,
            outerH: window.outerHeight,
            innerH: window.innerHeight,
            dpr: window.devicePixelRatio || 1,
        };

        handleVisibility = () => {
            visibilityEpoch += 1;
            lastVisibilityChangeAt = nativeNow();
            consecutiveTableHits = 0;
            if (document.visibilityState === "visible" && !devtoolsOpen) {
                checkDevTools();
            }
        };
        document.addEventListener("visibilitychange", handleVisibility);

        handleResize = () => {
            if (devtoolsOpen) return;
            if (isEmulatedMobileDevice()) {
                tripLockout();
                return;
            }
            const outerW = window.outerWidth;
            const outerH = window.outerHeight;
            const innerH = window.innerHeight;
            const dpr = window.devicePixelRatio || 1;

            const sameZoom = Math.abs(dpr - prevMetrics.dpr) < 0.01;
            const sameOuterH = Math.abs(outerH - prevMetrics.outerH) <= 8;
            const sameOuterW = Math.abs(outerW - prevMetrics.outerW) <= 8;
            const suddenBottomDock = prevMetrics.innerH - innerH >= 180;

            prevMetrics = { outerW, outerH, innerH, dpr };

            if (sameZoom && sameOuterH && sameOuterW && suddenBottomDock) {
                tripLockout();
                return;
            }
            checkDevTools();
        };
        window.addEventListener("resize", handleResize);

        stopProbesFn = stopProbes;
        interval = setInterval(checkDevTools, 500);

        workerBundle = createDebuggerWorker();
        if (workerBundle) {
            workerBundle.worker.onmessage = () => {
                if (devtoolsOpen || document.hidden) return;
                if (nativeNow() - lastVisibilityChangeAt < 400) return;
                tripLockout();
            };
        }

        lastVisibilityChangeAt = nativeNow();
        checkDevTools();
    } else if (devtoolsOpen) {
        if (subscribers.size > 0) {
            notifySubscribers();
        } else {
            mountFallbackLock();
        }
    }

    cleanupFn = () => {
        window.removeEventListener("keydown", blockShortcuts, true);
        window.removeEventListener("keyup", blockShortcuts, true);
        window.removeEventListener("contextmenu", blockContextMenu, true);
        window.removeEventListener("copy", blockCopyCut, true);
        window.removeEventListener("cut", blockCopyCut, true);
        window.removeEventListener("dragstart", blockDragStart, true);
        stopProbes();
        stopProbesFn = null;
        removeFallbackLock();
        restoreTextSelection();
        cleanupFn = null;
    };
}

export function cleanupDevToolsProtection() {
    cleanupFn?.();
}
