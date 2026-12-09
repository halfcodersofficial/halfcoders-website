/**
 * Word suggestions as someone types: the words that start with what they've
 * typed so far, best first. Built from a list of the most common English
 * words (`/suggestion-words`), the site's own words and common Bangla words
 * (`words.ts`), and the words this person types themselves, counted in their
 * browser — so their own words come up more the more they use them. Nothing
 * typed ever leaves the browser.
 */

import { BANGLA_WORDS, DOMAIN_WORDS } from "./words";

/**
 * One way of writing each letter: Bangla keyboards type য়, ড়, ঢ় and ো, ৌ
 * either as one character or as two, which look the same but wouldn't match.
 */
const sameForm = (text: string) => text.normalize("NFC").toLocaleLowerCase();

const banglaWords = [...new Set(BANGLA_WORDS.split(/\s+/).filter(Boolean).map(sameForm))];

/**
 * A word: letters and the marks that go with them (Bangla vowel signs, and
 * the zero-width joiners some Bangla letters are typed with), with an
 * apostrophe inside.
 */
export const WORD_AT_END = /\p{L}[\p{L}\p{M}‌‍'’]*$/u;
const WORD = /\p{L}[\p{L}\p{M}‌‍'’]*/gu;

/** How many suggestions show at once. */
export const MAX_SUGGESTIONS = 5;
/** Words kept per person; past it, the least used go. */
const MAX_LEARNED = 1500;
const storageKey = (userId: string) => `hc:text-suggestions:${userId}`;

/** Where the site's own words join the English list: among its everyday words. */
const DOMAIN_RANK = 2000;

let commonWords: string[] | null = null;
let wordsLoading: Promise<string[]> | null = null;

/** The common English words, most common first — fetched on first use, and the browser keeps them after that. */
export const loadCommonWords = () => {
    if (commonWords) return Promise.resolve(commonWords);
    wordsLoading ??= fetch("/suggestion-words")
        .then((response) => (response.ok ? response.text() : ""))
        .catch(() => "")
        .then((text) => {
            const english = text.split("\n").filter(Boolean);
            const domain = DOMAIN_WORDS.split(/\s+/).filter(Boolean);
            // A word in both keeps its first, more common place. Too short to complete: left out.
            // Nothing came (offline, say): just the site's own words, until the page is next loaded.
            commonWords = [...new Set([...english.slice(0, DOMAIN_RANK), ...domain, ...english.slice(DOMAIN_RANK)])].filter((word) => word.length >= 3);
            return commonWords;
        });
    return wordsLoading;
};

// ---- What this person types -------------------------------------------------

let learnedFor: string | null = null;
let learned = new Map<string, number>();
let saveTimer: number | undefined;

/** Whose words are learned — none while signed out, so a shared computer keeps each account's own. */
export const setSuggestionUser = (userId: string | null) => {
    if (userId === learnedFor) return;
    learnedFor = userId;
    learned = new Map();
    if (!userId) return;
    try {
        const stored = JSON.parse(window.localStorage.getItem(storageKey(userId)) ?? "{}") as Record<string, number>;
        learned = new Map(Object.entries(stored).filter(([, count]) => typeof count === "number"));
    } catch {
        // Private mode or a broken entry: start afresh.
    }
};

const save = () => {
    window.clearTimeout(saveTimer);
    const userId = learnedFor;
    if (!userId) return;
    saveTimer = window.setTimeout(() => {
        if (learned.size > MAX_LEARNED) {
            learned = new Map([...learned].sort((a, b) => b[1] - a[1]).slice(0, MAX_LEARNED));
        }
        try {
            window.localStorage.setItem(storageKey(userId), JSON.stringify(Object.fromEntries(learned)));
        } catch {
            // Storage full or blocked: suggestions just don't carry over.
        }
    }, 1000);
};

/** Counts the words in `text` — one finished as it's typed, or a suggestion picked. */
export const learnWords = (text: string) => {
    if (!learnedFor) return;
    let changed = false;
    for (const [word] of text.matchAll(WORD)) {
        const length = Array.from(word).length;
        if (length < 3 || length > 24) continue;
        const key = sameForm(word);
        learned.set(key, (learned.get(key) ?? 0) + 1);
        changed = true;
    }
    if (changed) save();
};

// ---- Suggesting --------------------------------------------------------------

/** "Want" after "W", "WANT" after "WA" — the way the person started the word. */
const matchCase = (word: string, prefix: string) => {
    const lower = prefix.toLocaleLowerCase();
    if (prefix === lower) return word;
    if (Array.from(prefix).length > 1 && prefix === prefix.toLocaleUpperCase()) return word.toLocaleUpperCase();
    return word.charAt(0).toLocaleUpperCase() + word.slice(1);
};

const BANGLA = /\p{Script=Bengali}/u;

/**
 * The words that start with `prefix` and go further, best first: a common
 * word scores by how common it is in its language's list (Bangla for a word
 * in Bangla letters, else English), and every time the person has typed a
 * word adds to its score — after a few times their own words come first.
 */
export const suggestWords = (prefix: string, common: string[]): string[] => {
    const lower = sameForm(prefix);
    if (!lower) return [];
    const base = BANGLA.test(lower) ? banglaWords : common;
    const scores = new Map<string, number>();

    base.forEach((word, index) => {
        if (word.length > lower.length && word.startsWith(lower)) scores.set(word, 60 * (1 - index / base.length));
    });
    for (const [word, count] of learned) {
        if (word.length > lower.length && word.startsWith(lower)) scores.set(word, (scores.get(word) ?? 0) + Math.min(count, 10) * 12);
    }

    return [...scores]
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_SUGGESTIONS)
        .map(([word]) => matchCase(word, prefix));
};
