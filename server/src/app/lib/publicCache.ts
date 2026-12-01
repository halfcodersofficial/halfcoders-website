import { NextFunction, Request, Response } from "express";

/**
 * A short in-process cache for the public catalogue (courses, bundles,
 * categories, reviews…), so a visitor browsing the site doesn't wake the
 * database. Neon suspends it after five idle minutes and counts every awake
 * minute against the plan's compute, and every visitor's browser asks for the
 * course lists as the page opens.
 *
 * Fresh by clearing, not only by age: any API write (see app.ts) and any
 * scheduler run (a module going live, a batch moving up) empties it at once,
 * so it never shows an edit late on this instance. MAX_AGE_MS bounds the rest:
 * time-derived fields (an enrolment window closing, a promotion ending) and a
 * write made on another instance, where several run.
 *
 * Only for responses that are the same for everyone. On a route behind
 * `optionalAuth`, put it *after* it: a signed-in request (`req.user`) always
 * goes to the handler, since its answer is personal ("already enrolled").
 */
const MAX_AGE_MS = 10 * 60_000;

/** A bound on memory: query strings make the keys open-ended. */
const MAX_ENTRIES = 500;

const entries = new Map<string, { body: string; expiresAt: number }>();

/** Bumped on every clear, so a response read before a write doesn't get stored after it. */
let generation = 0;

export const PUBLIC_CACHE_MAX_AGE_MS = MAX_AGE_MS;

/** How many answers are kept right now, for the admin page. */
export const publicCacheSize = () => entries.size;

/** Empties it; returns how many answers it held. */
export const clearPublicCache = () => {
    const cleared = entries.size;
    entries.clear();
    generation += 1;
    return cleared;
};

export const publicCache = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" || req.user) return next();

    const key = req.originalUrl;
    const hit = entries.get(key);
    if (hit && hit.expiresAt > Date.now()) {
        res.set("X-Cache", "HIT").type("application/json").send(hit.body);
        return;
    }
    if (hit) entries.delete(key);

    const readAt = generation;
    const json = res.json.bind(res);
    res.json = ((body: unknown) => {
        res.set("X-Cache", "MISS");
        if (res.statusCode === 200 && readAt === generation) {
            if (entries.size >= MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
            entries.set(key, { body: JSON.stringify(body), expiresAt: Date.now() + MAX_AGE_MS });
        }
        return json(body);
    }) as Response["json"];
    next();
};
