import { brotliCompressSync, constants } from "node:zlib";
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { layout } from "./layout.mjs";
import { shader } from "./shader.mjs";

function notices(out) {
    const version = readFileSync("workspace.blood", "utf8").match(/toolchain: "([\d.]+)"/)[1];
    const blood = join(homedir(), ".blood", "toolchains", "v" + version);
    for (const name of ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"]) {
        const notice = "blood-" + name.replace(/\.md$/, "").replace(/(LICENSE|NOTICES)$/, "$1.txt");
        copyFileSync(join(blood, name), join(out, "fonts", notice));
    }
}

// Both hosts use the generated layout. Only the local server negotiates Brotli sidecars.
export function bundle(folder, files, panoramaId) {
    const out = process.env.WEB_ROOT ?? "build/web";
    copyFileSync("build/game.wasm", join(out, "game.wasm"));
    writeFileSync(join(out, "game.wgsl"), shader(panoramaId));
    writeFileSync(join(out, "phone.wgsl"), shader(panoramaId, undefined, true));
    writeFileSync(join(out, "layout.mjs"), layout);
    cpSync("engine/web/fonts", join(out, "fonts"), {recursive: true});
    notices(out);
    for (const name of files) copyFileSync(join(folder, name), join(out, name));
    for (const name of readdirSync("engine/web")) {
        if (name.endsWith(".mjs")) copyFileSync(join("engine/web", name), join(out, name));
    }
    // A missing stylesheet can leave the canvas on top of every touch target.
    const index = join(out, "index.html");
    const html = readFileSync(index, "utf8").replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g,
        (_, name) => "<style>\n" + readFileSync(join(folder, name), "utf8") + "</style>");
    if (process.env.WEB_PAGES) {
        writeFileSync(index, html);
        return;
    }
    // Pages inlines this before the entry module. The local server only runs separate scripts.
    copyFileSync(new URL("./retry.js", import.meta.url), join(out, "retry.js"));
    writeFileSync(index, html
        .replace('<script type="module"', '<script src="retry.js"></script>\n<script type="module"'));
    for (const file of readdirSync(out).filter(name => /\.(mjs|wasm|html|wgsl)$/.test(name))) {
        const bytes = readFileSync(join(out, file));
        const packed = brotliCompressSync(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 9}});
        writeFileSync(join(out, file + ".br"), packed);
        console.log(file, bytes.length, "→", packed.length);
    }
}
