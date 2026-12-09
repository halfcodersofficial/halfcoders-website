"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import getCaretCoordinates from "textarea-caret";
import { useSession } from "@/hooks/useSession";
import { learnWords, loadCommonWords, setSuggestionUser, suggestWords, WORD_AT_END } from "@/lib/textSuggestions/engine";
import { cn } from "@/lib/utils";

/**
 * Word suggestions in every text box and text area of the site, the way a
 * search box suggests as you type: "w" offers "with", "what", "want"…
 * Mounted once (SiteListeners) and listening to the whole page, so a field
 * added anywhere gets it without asking. Tab (or a click) puts the word in;
 * ↑/↓ pick another, and Enter then takes that one; Esc closes it.
 *
 * Only free-text fields: not passwords, emails, numbers, links or codes —
 * anything with `spellCheck={false}`, a personal-details `autoComplete`, a
 * field that suggests on its own, or `data-suggest="off"` on it or around it.
 * Not on a phone or tablet: their keyboard suggests already.
 */

type Field = HTMLInputElement | HTMLTextAreaElement;

type Shown = {
    field: Field;
    /** The part of the word typed so far. */
    prefix: string;
    items: string[];
    index: number;
    /** Picked with ↑/↓ — only then does Enter take it rather than go to the field. */
    picked: boolean;
    /** Viewport pixels: where the list opens, and the top of the caret's line to open above if there's no room below. */
    left: number;
    top: number;
    lineTop: number;
};

const TEXT_TYPES = new Set(["text", "search"]);
const TEXT_MODES = new Set(["", "text", "search"]);
/** A character a word joins onto, so what follows isn't a new word: "a1b", "user@ex", "/pa", "file.tx". */
const JOINED_AFTER = /[\p{N}_@#/\\.:=]/u;
const WORD_CHAR = /[\p{L}\p{M}\p{N}_]/u;
/** Typed after a word, it's finished — counted toward the person's own words. */
const WORD_END = /^[\s.,!?;:)\]}"'।]$/u;

const isSuggestible = (target: EventTarget | null): target is Field => {
    if (!(target instanceof HTMLTextAreaElement) && !(target instanceof HTMLInputElement && TEXT_TYPES.has(target.type))) return false;
    if (target.readOnly || target.disabled || target.closest("[data-suggest='off']")) return false;
    if (target.getAttribute("spellcheck") === "false" || !TEXT_MODES.has(target.inputMode)) return false;
    const autocomplete = (target.getAttribute("autocomplete") ?? "").toLowerCase();
    if (autocomplete && autocomplete !== "on" && autocomplete !== "off") return false;
    if (target.getAttribute("role") === "combobox" || target.hasAttribute("aria-autocomplete") || target.hasAttribute("list")) return false;
    return !(target.maxLength > 0 && target.maxLength < 4);
};

/** The word the caret sits at the end of, as typed so far — none in the middle of a word or after a selection. */
const wordBeforeCaret = (field: Field) => {
    const caret = field.selectionStart;
    if (caret === null || caret !== field.selectionEnd) return null;
    const next = field.value.charAt(caret);
    if (next && WORD_CHAR.test(next)) return null;
    const before = field.value.slice(0, caret);
    const word = before.match(WORD_AT_END)?.[0];
    if (!word) return null;
    const joinedTo = before.charAt(before.length - word.length - 1);
    return joinedTo && JOINED_AFTER.test(joinedTo) ? null : word;
};

/** Under the caret's line in a text area; under the box itself for a one-line field. */
const placeAt = (field: Field) => {
    const rect = field.getBoundingClientRect();
    const caret = getCaretCoordinates(field, field.selectionEnd ?? field.value.length);
    const left = rect.left + caret.left - field.scrollLeft;
    if (field instanceof HTMLInputElement) return { left, top: rect.bottom + 4, lineTop: rect.top - 4 };
    // Kept inside the box, should the caret's line be scrolled out of it.
    const lineTop = Math.min(Math.max(rect.top + caret.top - field.scrollTop, rect.top), rect.bottom - caret.height);
    return { left, top: lineTop + caret.height + 4, lineTop: lineTop - 4 };
};

export default function TextSuggestions() {
    const { user } = useSession();
    const [shown, setShown] = useState<Shown | null>(null);
    // The list's own controls reach the listeners' state through these.
    const actions = useRef<{ insertWord: (word: string) => void; hover: (index: number) => void }>({ insertWord: () => undefined, hover: () => undefined });

    // Each account learns its own words — none while signed out.
    useEffect(() => setSuggestionUser(user?.id ?? null), [user?.id]);

    useEffect(() => {
        if (!window.matchMedia("(pointer: fine)").matches) return;

        let current: Shown | null = null;
        let common: string[] | null = null;
        let inserting = false;

        const show = (next: Shown | null) => {
            current = next;
            setShown(next);
        };
        const close = () => {
            if (current) show(null);
        };

        const suggestFor = (field: Field) => {
            const prefix = wordBeforeCaret(field);
            if (!prefix) return close();
            if (!common) {
                // First time anything is typed: fetch the words, then look again at what's there by then.
                void loadCommonWords().then((loaded) => {
                    common = loaded;
                    if (document.activeElement === field) suggestFor(field);
                });
                return;
            }
            const items = suggestWords(prefix, common);
            if (items.length === 0) return close();
            show({ field, prefix, items, index: 0, picked: false, ...placeAt(field) });
        };

        /** Puts the word in place of what's typed of it — as typing would, so undo and the page's own handlers see it. */
        const insertWord = (word: string) => {
            if (!current) return;
            const { field, prefix } = current;
            close();
            const caret = field.selectionStart ?? field.value.length;
            const start = caret - prefix.length;
            if (start < 0 || field.value.slice(start, caret) !== prefix) return;
            // At the very end, a space after it so the next word can start straight away.
            const text = caret === field.value.length ? `${word} ` : word;

            field.focus();
            field.setSelectionRange(start, caret);
            inserting = true;
            let done = false;
            try {
                done = document.execCommand("insertText", false, text);
            } catch {
                done = false;
            }
            if (!done) {
                // No insertText here: set the value the way React notices, and say it changed.
                const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")?.set;
                setValue?.call(field, field.value.slice(0, start) + text + field.value.slice(caret));
                field.setSelectionRange(start + text.length, start + text.length);
                field.dispatchEvent(new Event("input", { bubbles: true }));
            }
            inserting = false;
            learnWords(word);
        };

        actions.current = {
            insertWord,
            hover: (index) => {
                if (current && index !== current.index) show({ ...current, index, picked: true });
            },
        };

        const onInput = (event: Event) => {
            const field = event.target;
            if (inserting || !isSuggestible(field)) return;
            const input = event as InputEvent;
            if (input.isComposing) return;
            // A word just finished — a space or a stop after it, or a new line: it counts toward the person's own words.
            if ((input.inputType === "insertText" && input.data && WORD_END.test(input.data)) || input.inputType === "insertLineBreak") {
                const caret = field.selectionStart ?? 0;
                const finished = field.value.slice(0, caret - 1).match(WORD_AT_END)?.[0];
                if (finished) learnWords(finished);
            }
            // Deleting doesn't open the list, only keeps an open one up to date.
            if (input.inputType?.startsWith("delete") && !current) return;
            suggestFor(field);
        };

        const onCompositionEnd = (event: CompositionEvent) => {
            if (isSuggestible(event.target)) suggestFor(event.target);
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (!current || event.target !== current.field || event.isComposing) return;
            const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
            const take = () => {
                event.preventDefault();
                event.stopPropagation();
            };
            switch (event.key) {
                case "ArrowDown":
                case "ArrowUp": {
                    if (!plain) return close();
                    take();
                    const step = event.key === "ArrowDown" ? 1 : -1;
                    const count = current.items.length;
                    show({ ...current, index: (current.index + step + count) % count, picked: true });
                    return;
                }
                case "Tab":
                    if (!plain) return close();
                    take();
                    insertWord(current.items[current.index]);
                    return;
                case "Enter":
                    // Unless one was picked, Enter is the field's: a new line, or sending the form.
                    if (!plain || !current.picked) return close();
                    take();
                    insertWord(current.items[current.index]);
                    return;
                case "Escape":
                    // Only the list closes — not a dialog the field is in.
                    take();
                    close();
                    return;
                case "ArrowLeft":
                case "ArrowRight":
                case "Home":
                case "End":
                case "PageUp":
                case "PageDown":
                    close();
                    return;
            }
        };

        const onFocusOut = (event: FocusEvent) => {
            if (current && event.target === current.field) close();
        };
        // A click anywhere but the list (which keeps its own clicks to itself) closes it.
        const onPointerDown = () => close();
        const onScroll = () => {
            if (!current) return;
            if (!current.field.isConnected) return close();
            show({ ...current, ...placeAt(current.field) });
        };

        // The keys on the way in, before the field's own handlers (or a dialog's Esc) get them.
        window.addEventListener("keydown", onKeyDown, true);
        document.addEventListener("input", onInput, true);
        document.addEventListener("compositionend", onCompositionEnd, true);
        document.addEventListener("focusout", onFocusOut, true);
        document.addEventListener("pointerdown", onPointerDown);
        window.addEventListener("scroll", onScroll, { capture: true, passive: true });
        window.addEventListener("resize", close);
        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            document.removeEventListener("input", onInput, true);
            document.removeEventListener("compositionend", onCompositionEnd, true);
            document.removeEventListener("focusout", onFocusOut, true);
            document.removeEventListener("pointerdown", onPointerDown);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", close);
        };
    }, []);

    if (!shown || !shown.field.isConnected) return null;
    return createPortal(
        <SuggestionList shown={shown} onUse={(word) => actions.current.insertWord(word)} onHover={(index) => actions.current.hover(index)} />,
        document.body,
    );
}

/**
 * The list, styled as an editor's suggestions: each word with the typed part
 * marked, the picked one lit, and how to use it in a line at the bottom.
 */
function SuggestionList({ shown, onUse, onHover }: { shown: Shown; onUse: (word: string) => void; onHover: (index: number) => void }) {
    const ref = useRef<HTMLDivElement>(null);

    // Kept on screen: moved in from the right edge, and opened above the line when there's no room below.
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const { width, height } = el.getBoundingClientRect();
        el.style.left = `${Math.max(8, Math.min(shown.left, window.innerWidth - width - 8))}px`;
        el.style.top = `${shown.top + height <= window.innerHeight - 8 ? shown.top : Math.max(8, shown.lineTop - height)}px`;
    }, [shown.left, shown.top, shown.lineTop, shown.items.length]);

    // Pressing on the list mustn't take the focus from the field, or count as a click outside the dialog the field is in.
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const keepFocus = (event: Event) => {
            event.preventDefault();
            event.stopPropagation();
        };
        const notOutside = (event: Event) => event.stopPropagation();
        el.addEventListener("mousedown", keepFocus);
        el.addEventListener("pointerdown", notOutside);
        return () => {
            el.removeEventListener("mousedown", keepFocus);
            el.removeEventListener("pointerdown", notOutside);
        };
    }, []);

    // How much of each word to mark as typed: the words come in one written form (see `sameForm` in the engine), which can be longer or shorter than what was typed.
    const typed = shown.prefix.normalize("NFC").length;

    return (
        <div
            ref={ref}
            role="listbox"
            aria-label="Word suggestions"
            style={{ left: shown.left, top: shown.top }}
            className="fixed z-70 w-56 overflow-hidden rounded-md border border-editor-line bg-editor-panel text-editor-fg shadow-panel animate-in fade-in-0 zoom-in-95 duration-100"
        >
            <ul className="py-1">
                {shown.items.map((word, index) => {
                    const active = index === shown.index;
                    return (
                        <li
                            key={word}
                            role="option"
                            aria-selected={active}
                            onClick={() => onUse(word)}
                            onMouseMove={() => onHover(index)}
                            className={cn(
                                "flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm",
                                active ? "bg-primary/30 text-white" : "text-editor-fg/85",
                            )}
                        >
                            <span
                                aria-hidden
                                className="grid h-4 w-5 shrink-0 place-items-center rounded-[3px] bg-syn-func/20 font-mono text-[0.5625rem] font-bold text-syn-func"
                            >
                                ab
                            </span>
                            <span className="min-w-0 truncate">
                                <span className="font-semibold text-syn-string">{word.slice(0, typed)}</span>
                                {word.slice(typed)}
                            </span>
                        </li>
                    );
                })}
            </ul>
            <p className="border-t border-editor-line px-2.5 py-1 text-[0.6875rem] text-editor-muted">
                <kbd className="font-mono font-semibold text-editor-fg">Tab</kbd> to use · <kbd className="font-mono font-semibold text-editor-fg">Esc</kbd> to
                close
            </p>
        </div>
    );
}
