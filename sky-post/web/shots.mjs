// Run against "just serve-web". The DevTools pipe belongs to this process and opens no network port.
import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
const executable = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const profile = mkdtempSync(join(tmpdir(), "sky-post-"));
const browser = spawn(executable, [
    "--headless=new", "--enable-gpu", "--mute-audio", "--remote-debugging-pipe",
    "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-sync", "--disable-extensions",
    "--disable-component-update", "--use-mock-keychain", "--password-store=basic", "about:blank",
], {stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"]});

let serial = 0, stream = "";
const pending = new Map();
const pages = new EventEmitter();
const closed = once(browser, "close");
browser.on("error", fail);
browser.stdio[3].on("error", fail);
browser.on("exit", () => fail(Error("Chrome closed")));
function fail(error) {
    for (const item of pending.values()) item.reject(error);
    pending.clear();
}

browser.stdio[4].setEncoding("utf8").on("data", chunk => {
    stream += chunk;
    let end;
    while ((end = stream.indexOf("\0")) !== -1) {
        const message = JSON.parse(stream.slice(0, end));
        stream = stream.slice(end + 1);
        if (message.method === "Page.loadEventFired") pages.emit("loaded");
        const item = pending.get(message.id);
        if (!item) continue;
        pending.delete(message.id);
        clearTimeout(item.timer);
        if (message.error) item.reject(Error(message.error.message));
        else item.resolve(message.result);
    }
});

function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
        const id = ++serial;
        const timer = setTimeout(() => reject(Error("Timed out in " + method)), 90000);
        timer.unref();
        pending.set(id, {resolve, reject, timer});
        browser.stdio[3].write(JSON.stringify({id, method, params, sessionId}) + "\0");
    });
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

try {
    await once(browser, "spawn");
    const {targetInfos} = await send("Target.getTargets");
    const {targetId} = targetInfos.find(target => target.type === "page");
    const {sessionId} = await send("Target.attachToTarget", {targetId, flatten: true});
    const tab = (method, params) => send(method, params, sessionId);
    async function evaluate(fn, ...args) {
        const {result, exceptionDetails} = await tab("Runtime.evaluate", {
            expression: "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")", awaitPromise: true, returnByValue: true,
        });
        if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
    }
    await tab("Emulation.setDeviceMetricsOverride", {width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false});
    // A same-origin document without the interactive animation loop.
    await tab("Page.enable");
    const loaded = once(pages, "loaded", {signal: AbortSignal.timeout(15000)});
    const {errorText} = await tab("Page.navigate", {url: address + "/pictures.mjs"});
    if (errorText) throw Error("Start just serve-web first. " + errorText);
    await loaded;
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
} finally {
    if (browser.pid && browser.exitCode === null && !browser.signalCode) {
        const timeout = setTimeout(() => browser.kill("SIGTERM"), 4000);
        await send("Browser.close").catch(() => {});
        await closed.catch(() => {});
        clearTimeout(timeout);
    }
    await closed.catch(() => {});
    rmSync(profile, {recursive: true, force: true, maxRetries: 3});
}
