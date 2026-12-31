// Exercise the same release step as a built game without compiling the games.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { versionGame } from "../../engine/web/tools/pages.mjs";

const base = new URL("https://example.org/play/game/");
const paper = "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

function build(extra) {
    const directory = mkdtempSync(join(tmpdir(), "game-page-"));
    try {
        const content = join(directory, "content");
        mkdirSync(content);
        writeFileSync(join(content, "main.mjs"), "");
        writeFileSync(join(content, "index.html"), `<img hidden id="spare-letter" alt="" src="${paper}">
<script type="module" src="main.mjs"></script>${extra}`);
        const release = versionGame(content, base);
        return {release, html: readFileSync(join(directory, "index.html"), "utf8")};
    } finally {
        rmSync(directory, {recursive: true, force: true});
    }
}

const background = path => `<style>body{background:url(${path})}</style>`;
const style = background(paper.replace("data:", "DATA:"));
const {release, html} = build(style);
assert.ok(html.includes(`src="${paper}"`));
assert.ok(html.includes(style));
assert.ok(html.includes(`src="${release}/main.mjs"`));
for (const path of [
    "paper.webp", "../main.mjs", "https://example.org/play/game/paper.webp",
    "https://other.example/paper.webp", "//other.example/paper.webp", "blob:https://example.org/paper", "data-file:paper.webp",
]) {
    for (const tag of [`<img src="${path}">`, `<link href="${path}">`, background(path)]) {
        assert.throws(() => build(tag), {message: "Unversioned resource " + path});
    }
}
assert.throws(() => build('<img src="art/missing.webp">'), /Missing file .*\/art\/missing.webp/);
console.log("Game pages: inline images, versioned files and rejected resources");
