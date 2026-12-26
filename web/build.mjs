import { brotliCompressSync, constants } from "node:zlib";
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { layout } from "./layout.mjs";
import { shader } from "./shader.mjs";

const out = (process.env.WEB_ROOT ?? "build/web") + "/";
const pages = process.argv.includes("--pages");
copyFileSync("build/game.wasm", out + "game.wasm");
writeFileSync(out + "game.wgsl", shader());
writeFileSync(out + "phone.wgsl", shader(undefined, true));
writeFileSync(out + "layout.mjs", layout);
cpSync("web/fonts", out + "fonts", {recursive: true});
const version = readFileSync("workspace.blood", "utf8").match(/toolchain: "([\d.]+)"/)[1];
const blood = join(homedir(), ".blood", "toolchains", "v" + version);
for (const name of ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"]) {
    const notice = "blood-" + name.replace(/\.md$/, "").replace(/(LICENSE|NOTICES)$/, "$1.txt");
    copyFileSync(join(blood, name), out + "fonts/" + notice);
}
const files = ["index.html", "share.jpg", "touch.css", "main.mjs", "game.mjs", "display.mjs", "pictures.mjs", "assets.mjs", "storage.mjs"];
if (!pages) files.push("joy-con.html", "joy-con.mjs");
for (const name of files) copyFileSync("web/" + name, out + name);
for (const name of readdirSync("engine/web")) {
    if (name.endsWith(".mjs")) copyFileSync("engine/web/" + name, out + name);
}
// Pages handles HTTP compression. Only the local server negotiates precompressed copies.
if (!pages) for (const file of readdirSync(out).filter(name => /\.(mjs|wasm|html|wgsl)$/.test(name))) {
    const bytes = readFileSync(out + file);
    const packed = brotliCompressSync(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 9}});
    writeFileSync(out + file + ".br", packed);
    console.log(file, bytes.length, "→", packed.length);
}
