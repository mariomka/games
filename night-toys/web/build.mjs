import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bundle } from "../../engine/web/tools/bundle.mjs";
import { texts } from "./texts.mjs";

const out = process.env.WEB_ROOT ?? "build/toys-web";
mkdirSync(join(out, "art"), {recursive: true});
execFileSync("cwebp", ["-quiet", "-lossless", "-resize", "192", "192", "night-toys/art/icon.png", "-o", join(out, "art/icon.webp")]);

// Whoever reads the page without running it, such as a search engine, gets the first language.
const [original] = texts;
const speak = readFileSync("engine/web/language.js", "utf8")
    + readFileSync(new URL("./speak.js", import.meta.url), "utf8").replace("TEXTS", () => JSON.stringify(texts));
// The six stars of the loading page, on an arc under the moon.
const stars = Array.from({length: 6}, (_, n) => {
    const x = 40 + n * 44, y = 222 - Math.sin((n + 0.5) / 6 * Math.PI) * -14;
    const corners = Array.from({length: 10}, (_, k) => {
        const r = k % 2 ? 8 : 16, turn = k * Math.PI / 5;
        return (x + Math.sin(turn) * r).toFixed(1) + " " + (y - Math.cos(turn) * r).toFixed(1);
    });
    return `<path class="star" style="--n:${n}" d="M${corners.join("L")}Z" stroke="#ffdc62" stroke-width="5"/>`;
}).join("");
function write(html) {
    return html
        .replace("{{{stars}}}", stars)
        .replace(/{{(\w+)}}/g, (_, name) => {
            if (!original[name]) throw Error("No text for " + name);
            return original[name].replaceAll("&", "&amp;").replaceAll('"', "&quot;");
        })
        .replace('<script type="module"', () => "<script>" + speak + '</script>\n<script type="module"');
}

bundle({
    folder: import.meta.dirname, wasm: "build/toys.wasm", out, clay: true, write,
    files: ["index.html", "share.jpg", "main.mjs", "game.mjs", "maker.mjs", "workshop.mjs", "sound.mjs", "thumbs.mjs"],
});
