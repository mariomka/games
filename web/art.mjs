// Keep compression out of the server and never change the master paintings.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { large, small, pages } from "./pictures.mjs";

const version = execFileSync("cwebp", ["-version"], {encoding: "utf8"}).split("\n")[0];
if (version !== "1.6.0") throw new Error("Use cwebp 1.6.0 to reproduce these copies");
mkdirSync("build/web/art", {recursive: true});
let original = 0, packed = 0;
const names = [...large, ...small, ...pages];
for (const name of names) {
    const input = "sky-post/art/" + name + ".png";
    const output = "build/web/art/" + name + ".webp";
    const source = statSync(input);
    original += source.size;
    const target = statSync(output, {throwIfNoEntry: false});
    const recipe = statSync(import.meta.filename);
    if (!target || target.mtimeMs < Math.max(source.mtimeMs, recipe.mtimeMs)) {
        const bytes = readFileSync(input);
        const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
        const isPage = pages.includes(name);
        const limit = isPage ? 1536 : 1024;
        const resize = Math.max(width, height) > limit ? ["-resize", ...(width > height ? [limit, 0] : [0, limit])] : [];
        const sharp = name.startsWith("icon-") || name.startsWith("device-");
        const format = sharp ? ["-lossless"] : ["-q", isPage ? 92 : 88, "-alpha_q", 100, "-sharp_yuv"];
        execFileSync("cwebp", ["-quiet", "-m", 5, ...format, ...resize, input, "-o", output].map(String));
    }
    packed += statSync(output).size;
}
console.log(names.length, "island paintings,", original, "PNG bytes →", packed, "WebP bytes");
