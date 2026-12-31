// Keep compression out of the server and never change the master paintings.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAlbumOnly, isWorld, mapPrintWidth, phoneLayer } from "./pictures.mjs";

const version = execFileSync("cwebp", ["-version"], {encoding: "utf8"}).split("\n")[0];
if (version !== "1.6.0") throw new Error("Use cwebp 1.6.0 to reproduce these copies");
const folder = (process.env.WEB_ROOT ?? "build/web") + "/art";
mkdirSync(folder + "/phone", {recursive: true});
mkdirSync(folder + "/maps", {recursive: true});
let original = 0, packed = 0, mobile = 0, prints = 0, extra = 0;
const recipe = Math.max(statSync(import.meta.filename).mtimeMs, statSync(new URL("./pictures.mjs", import.meta.url)).mtimeMs);
const names = readdirSync("sky-post/art").filter(file => file.endsWith(".png") && !["icon.png", "icon-quit.png"].includes(file))
    .map(file => file.slice(0, -4));
for (const name of names) {
    const input = "sky-post/art/" + name + ".png";
    const source = statSync(input);
    original += source.size;
    const stale = file => !file || file.mtimeMs < Math.max(source.mtimeMs, recipe);
    const printWidth = mapPrintWidth(name);
    if (printWidth) {
        const print = folder + "/maps/" + name + ".webp";
        if (stale(statSync(print, {throwIfNoEntry: false}))) {
            execFileSync("cwebp", ["-quiet", "-m", "5", "-q", "80", "-alpha_q", "90", "-sharp_yuv",
                "-resize", String(printWidth), "0", input, "-o", print]);
        }
        prints++;
        extra += statSync(print).size;
    }
    if (isAlbumOnly(name)) continue;
    const output = folder + "/" + name + ".webp";
    const target = statSync(output, {throwIfNoEntry: false});
    if (stale(target)) {
        const bytes = readFileSync(input);
        const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
        const isPage = !isWorld(name);
        const limit = name === "harbour-storm" ? 4096 : isPage ? 1536 : 1024;
        const resize = Math.max(width, height) > limit ? ["-resize", ...(width > height ? [limit, 0] : [0, limit])] : [];
        const sharp = name.startsWith("icon-") || name.startsWith("device-");
        const format = sharp ? ["-lossless"] : ["-q", isPage ? 92 : 88, "-alpha_q", 100, "-sharp_yuv"];
        execFileSync("cwebp", ["-quiet", "-m", 5, ...format, ...resize, input, "-o", output].map(String));
    }
    packed += statSync(output).size;
    const size = phoneLayer(name);
    if (!size) continue;
    const phone = folder + "/phone/" + name + ".webp";
    if (stale(statSync(phone, {throwIfNoEntry: false}))) {
        execFileSync("cwebp", ["-quiet", "-m", 5, "-q", 88, "-alpha_q", 100, "-sharp_yuv",
            "-resize", ...size, input, "-o", phone].map(String));
    }
    mobile += statSync(phone).size;
}
console.log(names.length, "paintings,", original, "PNG bytes →", packed, "WebP bytes +", mobile, "phone bytes");
console.log(prints, "map prints,", extra, "WebP bytes");
