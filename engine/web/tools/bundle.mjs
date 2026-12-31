import { brotliCompressSync, constants } from "node:zlib";
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { layout } from "./layout.mjs";
import { shader } from "./shader.mjs";
import { share } from "./share.mjs";

function notices(out) {
    const version = readFileSync("workspace.blood", "utf8").match(/toolchain: "([\d.]+)"/)[1];
    const blood = join(homedir(), ".blood", "toolchains", "v" + version);
    for (const name of ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"]) {
        const notice = "blood-" + name.replace(/\.md$/, "").replace(/(LICENSE|NOTICES)$/, "$1.txt");
        copyFileSync(join(blood, name), join(out, "fonts", notice));
    }
}

function manifest({name, tag}) {
    // On the site the manifest lives one level below the stable address of the game.
    const start = process.env.WEB_PAGES ? "../" : "./";
    return {
        name, lang: tag, start_url: start, scope: start, display: "fullscreen", orientation: "landscape",
        icons: [
            {src: "icons/icon-192.png", sizes: "192x192", type: "image/png"},
            {src: "icons/icon-512.png", sizes: "512x512", type: "image/png"},
            {src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable"},
        ],
    };
}

// `panoramaId`, `clay`, `mixed` and `finish` go to the shader. `write` can change index.html first. Both hosts use the generated layout. Only the local server negotiates Brotli sidecars.
export function bundle({folder, files, wasm, out, page, panoramaId = 0xffffffff, clay = false, mixed = false, finish, write = html => html}) {
    cpSync(join(folder, "icons"), join(out, "icons"), {recursive: true});
    writeFileSync(join(out, "manifest.webmanifest"), JSON.stringify(manifest(page), null, 4) + "\n");
    copyFileSync(wasm, join(out, "game.wasm"));
    writeFileSync(join(out, "game.wgsl"), shader(panoramaId, {clay, mixed, finish}));
    writeFileSync(join(out, "phone.wgsl"), shader(panoramaId, {clay, mixed, finish, phone: true}));
    writeFileSync(join(out, "layout.mjs"), layout);
    cpSync("engine/web/fonts", join(out, "fonts"), {recursive: true});
    notices(out);
    for (const name of files) copyFileSync(join(folder, name), join(out, name));
    for (const name of readdirSync("engine/web")) {
        if (name.endsWith(".mjs")) copyFileSync(join("engine/web", name), join(out, name));
    }
    // A missing stylesheet can leave the canvas on top of every touch target.
    const index = join(out, "index.html");
    // The retry code itself must not have to wait for a download.
    const retry = readFileSync(new URL("./retry.js", import.meta.url), "utf8");
    const html = write(readFileSync(index, "utf8"))
        .replace("<!-- share -->", () => share(page))
        .replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g,
            (_, name) => "<style>\n" + readFileSync([folder, "engine/web"].map(place => join(place, name)).find(existsSync), "utf8") + "</style>")
        .replace('<script type="module"', () => "<script>" + retry + '</script>\n<script type="module"');
    writeFileSync(index, html);
    if (process.env.WEB_PAGES) return;
    for (const file of readdirSync(out).filter(name => /\.(mjs|wasm|html|wgsl)$/.test(name))) {
        const bytes = readFileSync(join(out, file));
        const packed = brotliCompressSync(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 9}});
        writeFileSync(join(out, file + ".br"), packed);
        console.log(file, bytes.length, "→", packed.length);
    }
}
