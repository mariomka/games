// Run against "just serve-web".
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withChrome } from "../../engine/web/tools/chrome.mjs";

const folder = process.argv[2];
if (!folder) throw Error("Choose an output directory");
mkdirSync(folder, {recursive: true});
const address = "http://localhost:" + (process.env.WEB_PORT ?? "18996");
const maps = ["islands", "winter", "storm", "roofs", "desert", "forest", "sea", "moon"];
const chapter = process.argv[3] ? maps.indexOf(process.argv[3]) : 0;
const visits = process.argv.slice(4).map(Number);
if (chapter < 0 || (process.argv[3] && !visits.length) || visits.some(x => !Number.isSafeInteger(x) || x < 0)) {
    throw Error("Use a map name followed by one or more nonnegative integer positions");
}

// The following two functions run in the test tab. Keep the game clock independent of GPU speed.
async function prepare(chapter, visit) {
    const html = await (await fetch("/")).text();
    const page = new DOMParser().parseFromString(html, "text/html");
    document.head.replaceChildren(page.querySelector("style"));
    document.body.replaceChildren(page.querySelector("canvas"));
    const {openGame} = await import("./game.mjs");
    window.game = await openGame(document.querySelector("canvas"), {
        mode: 1, onlyShots: true, chapter, visit, failed: error => { window.problem = error.message; },
    });
    window.frames = 0;
}

async function nextShot() {
    let status;
    do {
        if (window.problem) throw Error(window.problem);
        if (++window.frames > 30000) throw Error("No delivery in 30000 frames");
        status = await window.game.tick(1 / 60);
        if (window.frames % 100 === 0) await window.game.queue.onSubmittedWorkDone();
    } while (!window.game.shot);
    await window.game.queue.onSubmittedWorkDone();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (window.problem) throw Error(window.problem);
    return {name: window.game.shot, number: window.frames, delivered: status === 2};
}

await withChrome(async ({tab, evaluate, open}) => {
    await tab("Emulation.setDeviceMetricsOverride", {width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false});
    // A same-origin document without the interactive animation loop.
    await open(address + "/pictures.mjs");
    for (const visit of visits) {
        await evaluate(prepare, chapter, visit);
        const shot = await evaluate(nextShot);
        if (shot.name !== "visit.png") throw Error("Missing visit");
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        const name = "visit-" + visit + ".png";
        writeFileSync(join(folder, name), Buffer.from(data, "base64"));
        console.log(shot.number, maps[chapter], name);
        await evaluate(() => window.game.close());
    }
    if (!visits.length) await evaluate(prepare, 0, -1);
    const names = new Set();
    let delivered = false;
    for (let i = 0; !visits.length && i < 14; i++) {
        const shot = await evaluate(nextShot);
        if (!/^sky-post-[a-z0-9-]+\.png$/.test(shot.name) || names.has(shot.name)) throw Error("Bad picture name");
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        writeFileSync(join(folder, shot.name), Buffer.from(data, "base64"));
        names.add(shot.name);
        console.log(shot.number, shot.name);
        delivered = shot.delivered;
    }
    if (!visits.length) {
        if (!delivered) throw Error("The last picture missed the delivery");
        await evaluate(() => window.game.close());
    }
});
