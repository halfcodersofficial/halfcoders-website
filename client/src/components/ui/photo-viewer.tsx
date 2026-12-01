"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ExternalLink, ImageOff, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { canOptimizeImage } from "@/lib/imageHosts";

/**
 * A photo shown large over a dimmed page, for when a small avatar is too
 * small to recognise someone. Escape, the ×, or a click off the photo closes
 * it.
 *
 * The frame has a fixed square size, so a small upload still opens large.
 * Profile photos are saved as 512px squares, so the frame stops at 32rem
 * instead of blowing the photo up into a blur. Any other shape fits inside
 * the frame.
 */
export function PhotoViewer({
    src,
    alt,
    open,
    onOpenChange,
}: {
    src: string;
    /** Who or what the photo is. Also the caption and the dialog's title. */
    alt: string;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        setFailed(false);
    }, [src]);

    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
                <Dialog.Content
                    aria-describedby={undefined}
                    // The content covers the whole screen, so Radix never sees a click
                    // "outside" it. A click on the empty area around the photo closes it.
                    onClick={(event) => {
                        if (event.target === event.currentTarget) onOpenChange(false);
                    }}
                    className="fixed inset-0 z-50 grid place-items-center p-4 focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 sm:p-10"
                >
                    <Dialog.Title className="sr-only">{alt}</Dialog.Title>

                    <figure className="flex flex-col items-center gap-3">
                        <div className="relative size-[min(88vw,calc(100dvh-9rem),32rem)] overflow-hidden rounded-2xl bg-white/5 shadow-2xl ring-1 ring-white/10">
                            {failed ? (
                                <p className="absolute inset-0 grid place-content-center justify-items-center gap-2 p-6 text-center text-sm text-white/70">
                                    <ImageOff className="size-8" aria-hidden />
                                    Couldn&apos;t load this photo.
                                </p>
                            ) : (
                                <Image
                                    src={src}
                                    alt={alt}
                                    fill
                                    sizes="(max-width: 640px) 88vw, 512px"
                                    className="object-contain"
                                    unoptimized={!canOptimizeImage(src)}
                                    onError={() => setFailed(true)}
                                    priority
                                />
                            )}
                        </div>
                        <figcaption className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-white/80">
                            <span className="font-medium text-white">{alt}</span>
                            {!failed && (
                                <a
                                    href={src}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-sm underline-offset-4 hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                >
                                    Open original <ExternalLink className="size-3.5" aria-hidden />
                                </a>
                            )}
                        </figcaption>
                    </figure>

                    <Dialog.Close
                        className="absolute right-4 top-4 grid size-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                        aria-label="Close"
                    >
                        <X className="size-5" />
                    </Dialog.Close>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
