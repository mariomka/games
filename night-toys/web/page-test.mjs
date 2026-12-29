// Plays the real page in Chrome with fingers and keys, and breaks what it waits for. It serves the build itself.
// node night-toys/web/page-test.mjs [PICTURES_DIR]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { withChrome } from "../../engine/web/tools/chrome.mjs";
import { emulate } from "../../engine/web/tools/probe.mjs";

const [pictures] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, {recursive: true});
const port = process.env.WEB_PORT ?? "18994";
const address = "http://localhost:" + port + "/";
const server = spawn("node", ["engine/web/tools/serve.mjs", "--root", process.env.WEB_ROOT ?? "build/toys-web", "--port", port], {stdio: ["ignore", "pipe", "inherit"]});
await Promise.race([once(server.stdout, "data"), once(server, "exit").then(() => { throw Error("The build cannot be served on port " + port); })]);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Runs before the page.
function watch() {
    const probe = window.probe = {state: -1, draws: 0, log: [], devices: []};
    for (const kind of ["warn", "error"]) {
        const real = console[kind];
        console[kind] = (...words) => { probe.log.push(words.map(word => word?.message ?? String(word)).join(" ")); real(...words); };
    }
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
        const device = await ask.apply(this, args);
        probe.devices.push(device);
        return device;
    };
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, [module, {env}]) {
        const {engine_host_draw: draw} = env;
        const instance = new Real(module, {env: {...env, engine_host_draw(...args) { probe.draws++; return draw(...args); }}});
        const exports = {...instance.exports};
        exports.toys_start = (...args) => probe.handle = instance.exports.toys_start(...args);
        exports.toys_tick = (...args) => probe.state = instance.exports.toys_tick(...args);
        probe.finish = () => instance.exports.toys_finish(probe.handle);
        return {exports};
    }});
}

async function check(name, phone, run) {
    await withChrome(async chrome => {
        const {tab, evaluate, open} = chrome;
        await emulate(tab, phone);
        await tab("Emulation.setCPUThrottlingRate", {rate: 1});
        await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + watch + ")()"});
        const {width, height} = phone === "tablet" ? {width: 1280, height: 800} : phone ? {width: 915, height: 412} : {width: 1920, height: 1080};
        const see = () => evaluate(() => ({
            state: window.probe.state, draws: window.probe.draws, log: window.probe.log, devices: window.probe.devices.length, isCovered: !document.querySelector("main").hidden,
            shown: [...document.querySelectorAll("#touch button")].filter(button => button.offsetParent).map(button => button.dataset.action),
            text: document.querySelector("main").innerText.trim(), saved: localStorage.getItem("juguetes-de-noche.v1"),
        }));
        async function until(what, test, seconds = 20) {
            for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(40)) if (test(await see())) return;
            assert.fail(name + ": " + what + " never happened: " + JSON.stringify(await see()));
        }
        const touch = (type, ...points) => tab("Input.dispatchTouchEvent", {type, touchPoints: points.map(([x, y], id) => ({x, y, id}))});
        async function tap(across, down) {
            const at = [across * width, down * height];
            if (phone) { await touch("touchStart", at); await wait(50); await touch("touchEnd"); }
            else for (const type of ["mousePressed", "mouseReleased"]) await tab("Input.dispatchMouseEvent", {type, x: at[0], y: at[1], button: "left", clickCount: 1});
            await wait(120);
        }
        async function press(code) {
            for (const type of ["rawKeyDown", "keyUp"]) { await tab("Input.dispatchKeyEvent", {type, code, key: code}); await wait(60); }
        }
        async function look(what) {
            if (pictures) writeFileSync(join(pictures, name.replaceAll(" ", "-") + "-" + what + ".png"), Buffer.from((await tab("Page.captureScreenshot", {format: "png"})).data, "base64"));
        }
        // Sign `n` of the `count` in a pause, which hang half the height of the picture apart, or closer to fit its width.
        const sign = (n, count) => {
            const wide = width / height;
            return tap(0.5 + (n - (count - 1) / 2) * Math.min(wide * 1.84 / Math.max(count, 3), 1.02) / wide / 2, 0.5);
        };
        const start = async (path = "") => { await open(address + path); await until("the first picture", seen => seen.state === 0 && !seen.isCovered); };
        await run({...chrome, see, until, touch, tap, press, look, sign, start, width, height});
    });
    console.log("passed:", name);
}

try {
    // Each has a Chrome of its own, so they can run side by side.
    await Promise.all([
        check("fingers on a phone", true, async ({see, until, touch, tap, look, sign, start, evaluate, tab, width, height}) => {
            await start();
            assert.deepEqual((await see()).shown, ["pause"]);
            await look("page");
            await tap(0.23, 0.33);
            await until("the level", seen => seen.state === 1);
            assert.deepEqual((await see()).shown, ["move", "jump", "pause"]);
            const sizes = await evaluate(() => [...document.querySelectorAll("#touch button")].map(button => button.getBoundingClientRect().width));
            assert.ok(sizes.every(size => size >= 56), "too small for a child: " + sizes);
            await look("level");
            // One thumb on the stick and another anywhere on the picture.
            await touch("touchStart", [70, height - 70], [width * 0.6, height * 0.5]);
            await touch("touchMove", [120, height - 70], [width * 0.6, height * 0.5]);
            await wait(300);
            assert.equal(await evaluate(() => document.querySelectorAll("#touch .held").length), 1, "the picture is the button too");
            await touch("touchEnd");
            // Back in the browser opens the pause, and Back on the page would leave.
            await evaluate(() => history.back());
            await until("the pause", seen => seen.state === 2);
            await wait(500);
            assert.deepEqual((await see()).shown, []);
            await look("pause");
            await sign(3, 4);
            await until("the soft sound", seen => seen.saved?.includes("sound soft"));
            assert.equal((await see()).state, 2);
            await look("pause-soft");
            await sign(1, 4);
            await until("the level again", seen => seen.state === 1);
            await tap(0.95, 0.1);
            await until("the pause of its button", seen => seen.state === 2);
            await wait(500);
            await sign(2, 4);
            await until("the page", seen => seen.state === 0);
            await tap(0.95, 0.1);
            await wait(600);
            await look("page-pause");
            // Turned upright, the page turns with it.
            await tab("Emulation.setDeviceMetricsOverride", {width: height, height: width, deviceScaleFactor: 3.5, mobile: true, screenWidth: height, screenHeight: width});
            await wait(500);
            await look("upright");
            assert.deepEqual((await see()).log, []);
        }),
        check("fingers on a tablet", "tablet", async ({see, until, touch, tap, look, start, evaluate, width, height}) => {
            await start();
            assert.deepEqual((await see()).shown, ["pause"]);
            await look("page");
            await tap(0.23, 0.33);
            await until("the level", seen => seen.state === 1);
            assert.deepEqual((await see()).shown, ["move", "jump", "pause"]);
            await touch("touchStart", [width - 70, height - 70]);
            assert.equal(await evaluate(() => document.querySelector("#touch .held")?.dataset.action), "jump");
            await touch("touchEnd");
            await wait(6000);
            await look("level");
            assert.deepEqual((await see()).log, []);
        }),
        check("keys", false, async ({see, until, press, start}) => {
            await start();
            assert.deepEqual((await see()).shown, []);
            await press("Enter");
            await until("the level", seen => seen.state === 1);
            await press("Escape");
            await until("the pause", seen => seen.state === 2);
        }),
        check("two halves of a pair of Joy-Con", false, async ({tab, until, start, evaluate, look}) => {
            // Controllers only count on a page that has the focus.
            await tab("Emulation.setFocusEmulationEnabled", {enabled: true});
            await start();
            const hold = (...held) => evaluate(held => {
                const pads = held.map((down, index) => ({
                    index, connected: true, mapping: "standard", timestamp: performance.now(), axes: [0, 0, 0, 0],
                    id: "Joy-Con (STANDARD GAMEPAD Vendor: 057e Product: " + ["2006", "2007"][index] + ")",
                    buttons: Array.from({length: 17}, (_, n) => ({pressed: n === down, touched: n === down, value: Number(n === down)})),
                }));
                Object.defineProperty(navigator, "getGamepads", {value: () => pads, configurable: true});
            }, held);
            const push = async (...held) => { await hold(...held); await wait(150); await hold(-1, -1); await wait(150); };
            await hold(-1, -1);
            await wait(300);
            await push(0, -1);
            await until("the level", seen => seen.state === 1);
            await wait(500);
            await push(-1, 0);
            await wait(6000);
            await look("both");
            await push(-1, 9);
            await until("the pause", seen => seen.state === 2);
        }),
        check("a star that stays", false, async ({see, until, tap, press, look, start, evaluate}) => {
            await start();
            await tap(0.23, 0.33);
            await until("the level", seen => seen.state === 1);
            await evaluate(() => window.probe.finish());
            await until("the save", seen => seen.saved?.includes("done bedroom"));
            await press("Escape");
            await until("the pause", seen => seen.state === 2);
            await start();
            await wait(1500);
            await look("star");
            assert.ok((await see()).saved.includes("done bedroom"));
        }),
        check("a new GPU in the middle of a level", false, async ({see, until, tap, start, evaluate}) => {
            await start();
            await tap(0.5, 0.74);
            await until("the level", seen => seen.state === 1);
            await evaluate(() => window.probe.devices[0].destroy());
            await until("another GPU", seen => seen.devices === 2);
            const {draws} = await see();
            await until("more pictures", seen => seen.draws > draws + 30 && !seen.isCovered);
        }),
        check("a download that fails", true, async ({tab, open, until, look, see}) => {
            await tab("Network.enable");
            await tab("Network.setBlockedURLs", {urls: ["*/game.wasm"]});
            await open(address);
            await until("the message", seen => seen.text.length > 20);
            assert.ok((await see()).isCovered);
            await look("message");
        }),
    ]);
} finally {
    server.kill();
}
