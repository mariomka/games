import { copyFileSync, mkdirSync } from "node:fs";
import { bundle } from "../../engine/web/tools/bundle.mjs";
import { escapeHTML } from "../../engine/web/tools/share.mjs";
import { focus } from "./focus.mjs";
import { texts } from "./texts.mjs";

const out = process.env.WEB_ROOT ?? "build/quiz-web";
function write(html) {
    return html
        .replace(/{{(\w+)}}/g, (_, name) => {
            if (!texts[name]) throw Error("No text for " + name);
            return escapeHTML(texts[name]);
        })
        .replace('<script type="module"', () => "<script>const page = {say: " + JSON.stringify(texts) + '};</script>\n<script type="module"');
}

mkdirSync(out + "/questions", {recursive: true});
for (const deck of ["adults", "children"]) copyFileSync("quiz-night/questions/" + deck + ".tsv", out + "/questions/" + deck + ".tsv");
bundle({
    folder: import.meta.dirname, wasm: "build/quiz.wasm", out, page: texts, clay: true, mixed: true, finish: focus, write,
    files: ["index.html", "share.jpg", "main.mjs", "game.mjs", "pictures.mjs", "names.mjs"],
});
