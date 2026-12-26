// A fresh directory keeps old art, local reports and Brotli sidecars out of Pages.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = new URL(process.env.SITE_URL ?? "https://mariomka.github.io/games/");
if (base.protocol !== "https:" || !base.pathname.endsWith("/") || base.search || base.hash || base.username || base.password) {
    throw Error("SITE_URL must be an HTTPS directory ending in /");
}

const staging = mkdtempSync("build/pages-");
const content = join(staging, "content");
try {
    const env = {...process.env, WEB_ROOT: content};
    for (const script of ["sky-post/web/art.mjs", "sky-post/web/build.mjs"]) {
        execFileSync(process.execPath, [script, "--pages"], {env, stdio: "inherit"});
    }
    const hash = createHash("sha256");
    const retry = readFileSync("engine/web/tools/retry.js", "utf8");
    hash.update(retry);
    const index = join(content, "index.html");
    let bytes = 0;
    const files = readdirSync(content, {recursive: true, withFileTypes: true})
        .filter(file => file.isFile()).map(file => join(file.parentPath, file.name)).sort();
    for (const file of files) {
        const data = readFileSync(file);
        hash.update(file.slice(content.length)).update("\0").update(data);
        if (file !== index) bytes += data.length;
    }

    // One release prefix for all imports, fonts, textures, shaders and Wasm.
    const release = "v-" + hash.digest("hex").slice(0, 16);
    const html = readFileSync(index, "utf8")
        .replace('<script type="module"', '<script>\n' + retry + '</script>\n<script type="module"')
        .replace('property="og:url" content="./"', 'property="og:url" content="' + base.href + '"')
        .replace('content="share.jpg"', 'content="' + new URL(release + "/share.jpg", base) + '"')
        .replaceAll("url(fonts/", "url(" + release + "/fonts/")
        .replace(/((?:src|href)=")(art\/|main\.mjs|touch\.css)/g, "$1" + release + "/$2");
    const root = new URL(release + "/", base);
    for (const [, path] of html.matchAll(/(?:src="|href="|url\()([^")]+)/g)) {
        const url = new URL(path, base);
        if (!url.href.startsWith(root.href)) throw Error("Unversioned resource " + path);
        const file = join(content, url.href.slice(root.href.length));
        if (!files.includes(file)) throw Error("Missing file " + path);
    }
    bytes += Buffer.byteLength(html);
    rmSync(index);
    renameSync(content, join(staging, release));
    writeFileSync(join(staging, "index.html"), html);
    rmSync("build/pages", {recursive: true, force: true});
    renameSync(staging, "build/pages");
    console.log("Prepared build/pages", release, files.length, "files,", bytes, "bytes");
} finally {
    rmSync(staging, {recursive: true, force: true});
}
