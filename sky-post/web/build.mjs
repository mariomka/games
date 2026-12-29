import { bundle } from "../../engine/web/tools/bundle.mjs";
import { escapeHTML } from "../../engine/web/tools/share.mjs";
import { readFileSync } from "node:fs";
import { panoramaId } from "./pictures.mjs";

const texts = readFileSync("build/page-texts.json", "utf8").trim();
// Whoever reads the page without running it, such as a search engine, gets the first language.
const [original] = JSON.parse(texts);
const speak = readFileSync("engine/web/language.js", "utf8")
    + readFileSync(new URL("./speak.js", import.meta.url), "utf8").replace("TEXTS", () => texts);
function write(html) {
    return html
        .replace(/{{(\w+)}}/g, (_, name) => {
            if (!original[name]) throw Error("No text for " + name);
            return escapeHTML(original[name]);
        })
        .replace('<script type="module"', () => "<script>" + speak + '</script>\n<script type="module"');
}

bundle({
    folder: import.meta.dirname, wasm: "build/game.wasm", out: process.env.WEB_ROOT ?? "build/web", page: original, panoramaId, write,
    files: ["index.html", "share.jpg", "main.mjs", "game.mjs", "pictures.mjs", "assets.mjs", "chapter.mjs", "workshop.mjs"],
});
