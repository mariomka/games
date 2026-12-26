// Build each game in isolation. Keep relative imports inside its versioned directory.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function buildGame(recipe, directory, base) {
    const content = join(directory, "content");
    const env = {...process.env, WEB_ROOT: content, WEB_PAGES: "1"};
    execFileSync("just", [recipe], {env, stdio: "inherit"});
    const hash = createHash("sha256");
    const retry = readFileSync(new URL("./retry.js", import.meta.url), "utf8");
    hash.update(retry);
    const index = join(content, "index.html");
    const files = readdirSync(content, {recursive: true, withFileTypes: true})
        .filter(file => file.isFile()).map(file => join(file.parentPath, file.name)).sort();
    for (const file of files) {
        const data = readFileSync(file);
        hash.update(file.slice(content.length)).update("\0").update(data);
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
    rmSync(index);
    renameSync(content, join(directory, release));
    writeFileSync(join(directory, "index.html"), html);
    return release;
}
