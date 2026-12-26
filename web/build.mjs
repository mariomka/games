import { brotliCompressSync, constants } from "node:zlib";
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { layout } from "./layout.mjs";
import { shader } from "./shader.mjs";

const out = (process.env.WEB_ROOT ?? "build/web") + "/";
copyFileSync("build/game.wasm", out + "game.wasm");
writeFileSync(out + "game.wgsl", shader());
writeFileSync(out + "phone.wgsl", shader(undefined, true));
writeFileSync(out + "layout.mjs", layout);
cpSync("web/fonts", out + "fonts", {recursive: true});
const files = ["index.html", "main.mjs", "game.mjs", "display.mjs", "pictures.mjs", "assets.mjs", "storage.mjs", "joy-con.html", "joy-con.mjs"];
for (const name of files) copyFileSync("web/" + name, out + name);
for (const name of readdirSync("engine/web")) {
    if (name.endsWith(".mjs")) copyFileSync("engine/web/" + name, out + name);
}
for (const file of readdirSync(out).filter(name => /\.(mjs|wasm|html|wgsl)$/.test(name))) {
    const bytes = readFileSync(out + file);
    const packed = brotliCompressSync(bytes, {params: {[constants.BROTLI_PARAM_QUALITY]: 9}});
    writeFileSync(out + file + ".br", packed);
    console.log(file, bytes.length, "→", packed.length);
}
