// The same moments as `just night-toys --shots`, from the browser: node night-toys/web/shots.mjs DIR [--phone] [--port 18995]
//     [--level 1] [--times 5,14,40] [--demo 2]
// Without a level it takes the page. Run it against a served build.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { withChrome } from "../../engine/web/tools/chrome.mjs";

const {values, positionals: [folder]} = parseArgs({allowPositionals: true, options: {
    phone: {type: "boolean", default: false}, port: {type: "string", default: "18995"},
    level: {type: "string", default: "0"}, times: {type: "string", default: "2"}, demo: {type: "string", default: "0"},
}});
if (!folder) throw Error("Choose an output directory");
mkdirSync(folder, {recursive: true});
const address = "http://localhost:" + values.port;
const times = values.times.split(",").map(Number);
const level = Number(values.level);

// These two run in the tab, with a clock that does not depend on the GPU.
async function prepare(demo, level) {
    const html = await (await fetch("/")).text();
    const page = new DOMParser().parseFromString(html, "text/html");
    document.head.replaceChildren(...page.querySelectorAll("style"));
    document.body.replaceChildren(page.querySelector("canvas"));
    const {openGame} = await import("./game.mjs");
    window.game = await openGame(document.querySelector("canvas"), {demo, level, muted: true});
    window.shown = 0;
}
async function advance(until) {
    window.game.skip(until);
    let count = 0;
    // The native game counts the same way, in 32 bits.
    while (window.shown < until) {
        window.shown = Math.fround(window.shown + Math.fround(1 / 60));
        await window.game.tick(1 / 60);
        if (++count % 600 === 0) await new Promise(resolve => setTimeout(resolve));
    }
    await window.game.queue.onSubmittedWorkDone();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

await withChrome(async ({tab, evaluate, open, events}) => {
    events.on("Runtime.consoleAPICalled", ({args}) => console.error(...args.map(arg => arg.value ?? arg.description)));
    await tab("Runtime.enable");
    const [width, height, deviceScaleFactor] = values.phone ? [915, 412, 3.5] : [1600, 900, 1];
    await tab("Emulation.setDeviceMetricsOverride", {width, height, deviceScaleFactor, mobile: values.phone, screenWidth: width, screenHeight: height});
    if (values.phone) await tab("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5});
    // A document of the same origin without the loop of the page.
    await open(address + "/main.mjs");
    await evaluate(prepare, Number(values.demo), level - 1);
    for (const time of times) {
        await evaluate(advance, time);
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        const name = (level ? "level-" + level : "choose") + "-" + Math.trunc(time) + ".png";
        writeFileSync(join(folder, name), Buffer.from(data, "base64"));
        console.log(name);
    }
    await evaluate(() => window.game.close());
});
