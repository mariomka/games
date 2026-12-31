// Takes the pictures that stand for the game outside of it: the card of the home page, the previews of links and
// the icons. Run "just quiz-night-web" first and this whenever the table or the toys look different.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withChrome } from "../../engine/web/tools/chrome.mjs";
import { icon } from "../portraits/table.mjs";
import { screens, playing, serving, wait } from "./player.mjs";

const folder = mkdtempSync(join(tmpdir(), "cover-"));
const cwd = new URL("../..", import.meta.url).pathname;
const run = (tool, ...args) => execFileSync(tool, args, {stdio: ["ignore", "ignore", "inherit"], cwd});
const jpeg = (from, to) => run("sips", "-s", "format", "jpeg", "-s", "formatOptions", "86", from, "--out", to);
try {
    Object.assign(screens, {card: {width: 1600, height: 900, density: 1}, link: {width: 1200, height: 630, density: 1}});
    await serving(async address => {
        for (const screen of ["card", "link"]) await playing(address, screen, async ({tab, start, until, look}) => {
            // The title is the first thing on the page. The buttons after it mean nothing in a picture.
            await tab("Page.addScriptToEvaluateOnNewDocument", {source: `{
                const Real = WebAssembly.Instance;
                WebAssembly.Instance = new Proxy(Real, {construct(Real, [module, {env}]) {
                    const {engine_host_write: write} = env;
                    return new Real(module, {env: {...env, engine_host_write: (at, count, ...words) => write(at, Math.min(count, 1), ...words)}});
                }});
            }`});
            await start();
            await until("a settled picture", seen => seen.draws > 60);
            await wait(200);
            await look(screen);
        }, {pictures: folder});
    });
    run("cp", join(folder, "card.png"), "quiz-night/art/cover.png");
    jpeg(join(folder, "link.png"), "quiz-night/web/share.jpg");

    const draw = (name, size, body, box = "0 0 1024 1024") => execFileSync("rsvg-convert", ["-w", String(size), "-o", join(folder, name + ".png")],
        {input: `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="${box}">${body}</svg>`});
    const save = name => run("cp", join(folder, name + ".png"), "quiz-night/web/icons/" + name + ".png");
    // A browser tab has no room for the empty border of the Mac icon.
    for (const size of [16, 32]) { draw("favicon-" + size, size, icon(), "94 87 836 854"); save("favicon-" + size); }
    // Phones want them without transparency, and may cut a fifth off the one called maskable.
    for (const [name, size, box] of [["apple-touch-icon", 180], ["icon-192", 192], ["icon-512", 512], ["maskable-512", 512, "-40 -48 1104 1104"]]) {
        const [x, y, side] = (box ?? "88 78 848 848").split(" ");
        const back = `<rect x="${x}" y="${y}" width="${side}" height="${side}" fill="#6b1b31"/>`;
        const body = box ? icon(true).replace('<rect width="1024" height="1024"', `<rect x="${x}" y="${y}" width="${side}" height="${side}"`) : icon(true);
        draw(name, size, back + body, box ?? "88 78 848 848");
        run("ffmpeg", "-loglevel", "error", "-y", "-i", join(folder, name + ".png"), "-pix_fmt", "rgb24", "quiz-night/web/icons/" + name + ".png");
    }

    // The three games side by side, as the home page shows them.
    const inline = (file, type) => `data:${type};base64,` + readFileSync(join(cwd, file), "base64");
    const pad = readFileSync(join(cwd, "tools/home.html"), "utf8").match(/<h1[^>]*>\s*(<svg[\s\S]*?<\/svg>)/)[1];
    const cards = [["Correo del cielo", "sky-post", "story-ladder", "62%"], ["Juguetes de noche", "night-toys", "cover", "38%"], ["¡Lo tengo!", "quiz-night", "cover", "50%"]]
        .map(([name, game, cover, side]) => `<div><i style="background:url(${inline(game + "/art/" + cover + ".png", "image/png")}) ${side} 50%/cover"></i>
            <b><img src="${inline(game + "/web/icons/icon-192.png", "image/png")}">${name}</b></div>`).join("");
    const file = join(folder, "group.html");
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>
        @font-face { font-family: Nunito; src: url(${inline("engine/web/fonts/nunito.woff2", "font/woff2")}); font-weight: 200 1000 }
        * { box-sizing: border-box } body { margin: 0; width: 1200px; height: 630px; color: #23233f; font: 1000 28px Nunito; letter-spacing: -.02em;
            background: radial-gradient(#e9ddc9 1.15px, transparent 1.3px) 0 0/19px 19px #fff6df }
        h1 { margin: 0; padding: 26px 0 18px; display: flex; gap: 20px; justify-content: center; align-items: center; font-size: 84px; line-height: 1; letter-spacing: -.035em }
        h1 svg { width: 100px; transform: rotate(-10deg) }
        main { display: flex; gap: 26px; padding: 0 36px } div { flex: 1; height: 440px; border: 5px solid; border-radius: 36px; overflow: hidden; background: #fffdf6; box-shadow: 0 12px; display: flex; flex-direction: column }
        i { flex: 1; border-bottom: 5px solid } b { height: 92px; display: flex; align-items: center; justify-content: center; gap: 12px } img { width: 54px; border-radius: 14px }
    </style><h1>${pad}Juegos</h1><main>${cards}</main>`);
    await withChrome(async ({tab, open, evaluate}) => {
        await tab("Emulation.setDeviceMetricsOverride", {width: 1200, height: 630, deviceScaleFactor: 1, mobile: false});
        await open("file://" + file);
        await evaluate(() => document.fonts.ready.then(() => 0));
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        writeFileSync(join(folder, "group.png"), Buffer.from(data, "base64"));
    });
    jpeg(join(folder, "group.png"), "tools/share/night-toys+quiz-night+sky-post.jpg");
} finally {
    rmSync(folder, {recursive: true, force: true});
}
