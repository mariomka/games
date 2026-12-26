import { brotliCompressSync, constants } from "node:zlib";
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { layout, uniforms } from "./layout.mjs";

const out = (process.env.WEB_ROOT ?? "build/web") + "/";
copyFileSync("build/game.wasm", out + "game.wasm");
const source = path => readFileSync(path, "utf8");
const shader = ["diagnostic(off, derivative_uniformity);", uniforms,
    source("engine/web/scene.wgsl"), source("engine/web/effects.wgsl")].join("\n");
writeFileSync(out + "game.wgsl", shader);
writeFileSync(out + "layout.mjs", layout);
cpSync("web/fonts", out + "fonts", {recursive: true});
for (const name of ["index.html", "main.mjs", "game.mjs", "pictures.mjs", "assets.mjs", "storage.mjs"]) copyFileSync("web/" + name, out + name);
for (const name of readdirSync("engine/web")) {
    if (name.endsWith(".mjs")) copyFileSync("engine/web/" + name, out + name);
}
for (const file of readdirSync(out).filter(name => /\.(mjs|wasm|html|wgsl)$/.test(name))) {
    const bytes = readFileSync(out + file);
    const packed = brotliCompressSync(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 9}});
    writeFileSync(out + file + ".br", packed);
    console.log(file, bytes.length, "→", packed.length);
}
