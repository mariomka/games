import { bundle } from "../../engine/web/tools/bundle.mjs";
import { escapeHTML } from "../../engine/web/tools/share.mjs";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { panoramaId } from "./pictures.mjs";

const texts = readFileSync("build/page-texts.json", "utf8").trim();
// Whoever reads the page without running it, such as a search engine, gets the first language.
const [original] = JSON.parse(texts);
const speak = readFileSync("engine/web/language.js", "utf8")
    + readFileSync(new URL("./speak.js", import.meta.url), "utf8").replace("TEXTS", () => texts);

// Keep the paper behind the ink and the yellow join buttons readable if the connection
// drops after the title. These small copies travel with the page, without more requests.
function spares() {
    const devices = readdirSync("sky-post/art").filter(file => /^device-[\w-]+\.png$/.test(file));
    return [...devices, "letter.png", "album-page.png"].map(file => {
        const width = file.startsWith("device-") ? "112" : "80";
        const image = execFileSync("cwebp", ["-quiet", "-q", "68", "-alpha_q", "88", "-sharp_yuv",
            "-resize", width, "0", "sky-post/art/" + file, "-o", "-"]);
        return `<img hidden id="spare-${file.slice(0, -4)}" alt="" src="data:image/webp;base64,${image.toString("base64")}">`;
    }).join("\n");
}

function write(html) {
    return html
        .replace(/{{(\w+)}}/g, (_, name) => {
            if (!original[name]) throw Error("No text for " + name);
            return escapeHTML(original[name]);
        })
        .replace('<script type="module"', () => "<script>" + speak + '</script>\n<script type="module"')
        .replace("</body>", () => spares() + "\n</body>");
}

bundle({
    folder: import.meta.dirname, wasm: "build/game.wasm", out: process.env.WEB_ROOT ?? "build/web", page: original, panoramaId, write,
    files: ["index.html", "share.jpg", "main.mjs", "game.mjs", "pictures.mjs", "assets.mjs", "chapter.mjs", "workshop.mjs"],
});
