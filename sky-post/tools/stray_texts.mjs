// Finds texts for the player outside `languages/`. Part of "just lint".
// In quotes, two words in a row, a capitalised word or an accented letter count as one.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const game = join(import.meta.dirname, "..");
// What players never read: tests, tools for the terminal and the format of the saved game.
const others = /(_tests|sweep|rehearsal|returns|audition(_main)?|drive|reel|viewer|ghosts|bulk_bake|package|save)\.blood$/;
const failure = /eprintln|HostError/;
const words = /\p{L}{2,} +\p{L}|^\p{Lu}\p{Ll}{2,}|[À-ÿ]/u;

const stray = [];
for (const name of readdirSync(game, {recursive: true})) {
    const isCode = name.endsWith(".blood") && !others.test(name) && !/^languages[/.]/.test(name);
    const isPage = name === "web/index.html";
    if (!isCode && !isPage) continue;
    readFileSync(join(game, name), "utf8").split("\n").forEach((line, n) => {
        const isSkipped = /^\s*\/\//.test(line) || failure.test(line);
        if (isSkipped) return;
        // Values in braces and names of keys in brackets are not words.
        const quoted = [...line.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(([, text]) => text.replace(/\$\{[^}]*\}?|\$\w+|\[[^\]]*\]?/g, ""));
        const shown = line.replace(/<[^>]*>|{{\w+}}/g, "");
        const isStray = isCode ? quoted.some(text => words.test(text)) : /<\/(p|a|output|title)>/.test(line) && /\p{L}/u.test(shown);
        if (isStray) stray.push(`${name}:${n + 1}: ${line.trim()}`);
    });
}
if (stray.length) {
    console.error("Texts for the player belong in sky-post/languages:\n" + stray.join("\n"));
    process.exit(1);
}
