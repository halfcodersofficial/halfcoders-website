"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { takeCoupon } from "@/components/shared/CouponCapture";
import { isOfferLive, OFFER, OFFER_SIZES, OFFER_SRCSET, offerImageUrl } from "@/lib/offer";

/** The page shows itself first; the popup follows. */
const DELAY_MS = 700;
/** A picture slower than this has missed its moment: no popup this visit. */
const LOAD_LIMIT_MS = 8000;

/** The catalogue shows the popup once per page load: browsing back to it doesn't bring it back. */
let landingShown = false;

/**
 * Whether this page load began at `path`: the address typed, followed or
 * redirected to ("/" lands on /courses). Navigating inside the site doesn't
 * count.
 */
const landedOn = (path: string) => {
    const entry = performance.getEntriesByType?.("navigation")?.[0];
    if (!entry) return false;
    try {
        return new URL(entry.name).pathname === path;
    } catch {
        return false;
    }
};

/** Resolves once the picture is downloaded and decoded, so the popup opens whole rather than as an empty frame. */
const loadPicture = () =>
    new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.sizes = OFFER_SIZES;
        img.srcset = OFFER_SRCSET;
        img.src = offerImageUrl(1100);
        img.decode().then(resolve, () => {
            if (img.complete && img.naturalWidth) return resolve();
            img.onload = () => resolve();
            img.onerror = () => reject(new Error("offer picture failed"));
        });
        setTimeout(() => reject(new Error("offer picture too slow")), LOAD_LIMIT_MS);
    });

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A SweetAlert is open: a signed-in student's login pop-ups (LoginPopupListener), a confirm. */
const alertOpen = () => document.body.querySelector(":scope > .swal2-container") !== null;

interface OfferModalProps {
    /**
     * `visit`: every time the page is opened (the homepage). `landing`: only
     * when the visit starts on this page — the catalogue, where "/" lands.
     */
    show?: "visit" | "landing";
}

/**
 * The campaign popup (lib/offer.ts): the offer's own picture, all of it one
 * link. Claim Offer keeps the coupon for checkout, which applies it by
 * itself, and opens the catalogue. Shows only while the offer runs, never to
 * someone who just arrived with a coupon link, and opens once the picture
 * has loaded — no picture, no popup.
 *
 * One popup at a time: while a SweetAlert is open (a login pop-up) the offer
 * waits, and one that opens over it sends it away until it's answered.
 *
 * The picture is the whole design; around it only the editor's own pieces —
 * its dark scrim and a close key in the editor's colours.
 */
export default function OfferModal({ show = "visit" }: OfferModalProps) {
    const router = useRouter();
    // Due: picked to show and not yet closed. Shown: due, and no SweetAlert in the way.
    const [due, setDue] = useState(false);
    const [blocked, setBlocked] = useState(false);
    const content = useRef<HTMLDivElement>(null);
    // Read while rendering, before any effect: CouponCapture tidies `?coupon=`
    // out of the address in its own.
    const [cameWithCoupon] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("coupon"));

    useEffect(() => {
        if (!isOfferLive() || cameWithCoupon) return;
        if (show === "landing" && (landingShown || !landedOn(window.location.pathname))) return;

        let cancelled = false;
        Promise.all([loadPicture(), wait(DELAY_MS)])
            .then(() => {
                if (cancelled) return;
                if (show === "landing") landingShown = true;
                setDue(true);
                router.prefetch("/courses");
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, [show, cameWithCoupon, router]);

    // SweetAlert puts its container straight on <body>.
    useEffect(() => {
        if (!due) return;
        const check = () => setBlocked(alertOpen());
        check();
        const observer = new MutationObserver(check);
        observer.observe(document.body, { childList: true });
        return () => observer.disconnect();
    }, [due]);

    const claim = (event: MouseEvent<HTMLAnchorElement>) => {
        // A new tab or window opens the link itself, and its `?coupon=` does the rest there.
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        setDue(false);
        void takeCoupon(OFFER.code);
        router.push("/courses");
    };

    const spot = OFFER.button;

    return (
        <Dialog.Root
            open={due && !blocked}
            onOpenChange={(open) => {
                if (!open) setDue(false);
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-60 grid place-items-center overflow-y-auto bg-editor/60 p-3 backdrop-blur-[3px] data-[state=closed]:duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 sm:p-6">
                    <Dialog.Content
                        ref={content}
                        lang="bn"
                        className="offer-pop relative focus:outline-none"
                        // As wide as the screen allows, and short enough to fit it whole.
                        style={{ width: `min(100%, 62rem, calc((100dvh - 6rem) * ${OFFER.image.width} / ${OFFER.image.height}))` }}
                        // Focus the popup itself: a ring round the whole picture on
                        // open would look like a fault. Tab reaches the link and ×.
                        onOpenAutoFocus={(event) => {
                            event.preventDefault();
                            content.current?.focus({ preventScroll: true });
                        }}
                    >
                        <Dialog.Title className="sr-only">{OFFER.title}</Dialog.Title>
                        <Dialog.Description className="sr-only">{OFFER.description}</Dialog.Description>

                        {/* The query container: corners and the × scale with the picture. */}
                        <div className="@container relative">
                            <a
                                href={`/courses?coupon=${OFFER.code}`}
                                onClick={claim}
                                className="group relative block rounded-[1.9cqw] shadow-panel outline-offset-4 focus-visible:outline-3 focus-visible:outline-primary-300"
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary sizes it per screen (srcSet); the optimizer would only fetch it again */}
                                <img
                                    src={offerImageUrl(1100)}
                                    srcSet={OFFER_SRCSET}
                                    sizes={OFFER_SIZES}
                                    width={OFFER.image.width}
                                    height={OFFER.image.height}
                                    alt={OFFER.linkLabel}
                                    draggable={false}
                                    className="block h-auto w-full select-none"
                                />
                                {/* Over the picture's own button: darkens under the pointer, and a light crosses it now and then. */}
                                <span
                                    aria-hidden
                                    className="absolute overflow-hidden rounded-[0.95cqw] bg-black/0 transition-colors duration-200 group-hover:bg-black/12 group-active:bg-black/20"
                                    style={{ left: `${spot.left}%`, top: `${spot.top}%`, width: `${spot.width}%`, height: `${spot.height}%` }}
                                >
                                    <span className="offer-sheen absolute inset-y-0 -left-1/3 w-1/3" />
                                </span>
                            </a>

                            {/* Phones: above the picture, clear of it. Wider: inside its top corner, within the drawn frame. */}
                            <Dialog.Close
                                lang="en"
                                aria-label="Close"
                                className="absolute bottom-full right-0 mb-2.5 grid size-9 place-items-center rounded-card bg-editor text-editor-fg shadow-panel ring-1 ring-editor-line transition-colors hover:bg-editor-raised hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300 sm:top-[2.6cqw] sm:right-[2.6cqw] sm:bottom-auto sm:mb-0 sm:size-10"
                            >
                                <X className="size-4.5 sm:size-5" strokeWidth={2.25} />
                            </Dialog.Close>
                        </div>
                    </Dialog.Content>
                </Dialog.Overlay>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
