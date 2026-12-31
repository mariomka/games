// The browser copies of the paintings. The masters stay as they are.
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { fileOf, layers, paintings } from "./pictures.mjs";

const version = execFileSync("cwebp", ["-version"], {encoding: "utf8"}).split("\n")[0];
if (version !== "1.6.0") throw new Error("Use cwebp 1.6.0 to reproduce these copies");
const folder = (process.env.WEB_ROOT ?? "build/quiz-web") + "/art";
mkdirSync(folder, {recursive: true});
let masters = 0, copies = 0;
for (const path of paintings.keys()) {
    const output = folder + "/" + fileOf(path);
    // The symbols are flat ink that has to stay sharp.
    const quality = layers.small.includes(path) ? ["-lossless"] : ["-q", "86", "-alpha_q", "95", "-sharp_yuv"];
    execFileSync("cwebp", ["-quiet", "-m", "6", ...quality, path, "-o", output]);
    masters += statSync(path).size;
    copies += statSync(output).size;
}
console.log(paintings.size, "paintings,", masters, "PNG bytes →", copies, "WebP bytes");
