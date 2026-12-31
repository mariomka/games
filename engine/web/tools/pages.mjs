// Build each game in isolation. Keep relative imports inside its versioned directory.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { escapeHTML } from "./share.mjs";

export function buildGame(recipe, directory, base) {
    const content = join(directory, "content");
    const env = {...process.env, WEB_ROOT: content, WEB_PAGES: "1"};
    execFileSync("just", [recipe], {env, stdio: "inherit"});
    return versionGame(content, base);
}

export function versionGame(content, base) {
    const directory = dirname(content);
    const hash = createHash("sha256");
    const index = join(content, "index.html");
    const files = readdirSync(content, {recursive: true, withFileTypes: true})
        .filter(file => file.isFile()).map(file => join(file.parentPath, file.name)).sort();
    for (const file of files) {
        const data = readFileSync(file);
        hash.update(file.slice(content.length)).update("\0").update(data);
    }

    // One release prefix for all imports, fonts, textures, shaders and Wasm.
    const release = "v-" + hash.digest("hex").slice(0, 16);
    const root = new URL(release + "/", base);
    const image = new URL("share.jpg", root);
    const html = readFileSync(index, "utf8")
        .replace('property="og:url" content="./"', () => 'property="og:url" content="' + escapeHTML(base.href) + '"')
        .replaceAll('content="share.jpg"', () => 'content="' + escapeHTML(image.href) + '"')
        .replaceAll("url(fonts/", "url(" + release + "/fonts/")
        .replace(/((?:src|href)=")(art\/|icons\/|manifest\.webmanifest|main\.mjs)/g, "$1" + release + "/$2");
    for (const [, path] of html.matchAll(/(?:src="|href="|url\()([^")]+)/g)) {
        const url = new URL(path, base);
        const inline = url.protocol === "data:";
        if (inline) continue;
        if (!url.href.startsWith(root.href)) throw Error("Unversioned resource " + path);
        const file = join(content, url.href.slice(root.href.length));
        if (!files.includes(file)) throw Error("Missing file " + path);
    }
    rmSync(index);
    renameSync(content, join(directory, release));
    writeFileSync(join(directory, "index.html"), html);
    return release;
}
