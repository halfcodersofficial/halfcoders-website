import { readFileSync } from "node:fs";
import path from "node:path";
import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from "obscenity";

/**
 * The common English words text suggestions start from, one per line, most
 * common first, from `most-common-words-by-language`. Built once at build
 * time into a static file, so it costs the server nothing to serve — and the
 * browser only fetches it when someone first types in a text box.
 *
 * Its word file is read directly: the package's own loader needs `lodash`
 * without listing it, so under pnpm it can't load. Its Bangla list isn't
 * used at all — the vowel signs are missing from every word in it ("আছ" for
 * "আছে") — so Bangla suggestions come from each person's own words only.
 *
 * Students use the site: swear words, and anything sexual or otherwise not
 * for a classroom, are taken out before the list ever leaves here
 * (`obscenity`, plus the words below).
 */

const WORDS_FILE = path.join(process.cwd(), "node_modules/most-common-words-by-language/build/resources/english.txt");

/**
 * Words `obscenity` lets through that still shouldn't be offered while a
 * student types. Not in it: words with a meaning in programming or plain
 * speech — kill (a process), hell (callback hell), shot, shut, strip, slots,
 * hot (reload), crack, bet.
 */
const SITE_BLOCKED = new Set(
    `
    sex sexy sexual sexually sexuality porn porno pornography nude nudes nudity naked xxx erotic erotica
    escort escorts fetish horny kinky lust seduce seductive lingerie bikini panties thong bra bras busty
    breast breasts nipple nipples butt butts booty babe babes milf playboy threesome bdsm bondage vibrator
    masturbation sperm semen virgin virginity mistress prostitute prostitution hooker brothel stripper
    viagra cialis

    drug drugs marijuana weed cocaine heroin meth alcohol beer wine vodka whiskey drunk cigarette cigarettes
    tobacco smoking casino casinos gambling gamble betting poker lottery

    suicide murder murderer terrorist terrorism terror bomb gun guns weapon weapons shoot shooting gore slave

    damn crap sucks suck stupid dumb idiot moron loser bloody hate
    `
        .split(/\s+/)
        .filter(Boolean),
);

const profanity = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

export const dynamic = "force-static";

export function GET() {
    const words = readFileSync(WORDS_FILE, "utf8")
        .split("\n")
        .map((word) => word.trim().toLowerCase())
        .filter((word) => /^[a-z][a-z']*$/.test(word) && !SITE_BLOCKED.has(word) && !profanity.hasMatch(word));

    return new Response([...new Set(words)].join("\n"), {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            // The same until the next deploy; a week in the browser is plenty.
            "Cache-Control": "public, max-age=604800",
        },
    });
}
