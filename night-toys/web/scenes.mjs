// Measures the real page while a child opens a level, plays, celebrates and comes back. Run it against a served build, with
// nothing else busy on the machine.
// node night-toys/web/scenes.mjs OUTPUT.json [--phone] [--port 18995] [--level 1] [--trace] [--memory] [--triangles] [--pictures DIR]
// Without a level it goes through the six, in real time: half a minute for each.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { withChrome } from "../../engine/web/tools/chrome.mjs";
import { emulate, injected, line, sample, summarise, trace, watch } from "../../engine/web/tools/probe.mjs";

const flag = {type: "boolean", default: false};
const {values, positionals: [output]} = parseArgs({allowPositionals: true, options: {
    phone: flag, trace: flag, memory: flag, triangles: flag, port: {type: "string", default: "18995"},
    level: {type: "string"}, pictures: {type: "string"},
}});
if (!output?.endsWith(".json")) throw Error("Choose a .json file for the results");
if (values.pictures) mkdirSync(values.pictures, {recursive: true});
const levels = values.level ? [Number(values.level)] : [1, 2, 3, 4, 5, 6];
// Where each picture of the page is, in parts of the screen.
const pictures = [[0.23, 0.33], [0.5, 0.36], [0.76, 0.36], [0.19, 0.74], [0.5, 0.74], [0.82, 0.74]];

// How much each frame draws, shadows included. Counting takes time, so it is for a run of its own.
function countTriangles() {
    const probe = window.probe;
    let triangles = 0;
    probe.triangles = [];
    const draw = GPURenderPassEncoder.prototype.drawIndexed;
    GPURenderPassEncoder.prototype.drawIndexed = function (indices, instances, ...rest) {
        triangles += indices / 3 * instances;
        draw.call(this, indices, instances, ...rest);
    };
    probe.count = () => {
        probe.triangles.push([performance.now(), triangles]);
        triangles = 0;
    };
}

try { await withChrome(async ({send, tab, evaluate, open, events}) => {
    const {phone} = values;
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await emulate(tab, phone);
    const finishTrace = values.trace ? await trace(send, events) : undefined;
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: injected(watch, values.trace, "toys") + (values.triangles ? injected(countTriangles) : "")});
    await open("http://localhost:" + values.port + "/");

    const now = () => evaluate(() => performance.now());
    const state = () => evaluate(() => {
        const cover = document.querySelector("main"), {state, draws, errors, played} = window.probe;
        if (errors.length || document.querySelector("a:not([hidden])")) throw Error("The game failed: " + errors + cover.textContent);
        return {state, played, ready: cover.hidden, draws: draws.length};
    });
    async function until(test, seconds = 40) {
        for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
            if (test(await state())) return;
            await wait(50);
        }
        throw Error("Nothing happened in " + seconds + " s: " + JSON.stringify({...await state(), warnings: await evaluate(() => window.probe.warnings)}));
    }
    const {width, height} = await evaluate(() => ({width: innerWidth, height: innerHeight}));
    async function tap([across, down]) {
        const x = across * width, y = down * height;
        if (phone) {
            await tab("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]});
            await wait(60);
            return tab("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        }
        await tab("Input.dispatchMouseEvent", {type: "mousePressed", x, y, button: "left", clickCount: 1});
        await wait(60);
        await tab("Input.dispatchMouseEvent", {type: "mouseReleased", x, y, button: "left", clickCount: 1});
    }
    const key = (type, code) => tab("Input.dispatchKeyEvent", {type, code, key: code});
    async function hold(code, ms) {
        await key("rawKeyDown", code);
        await wait(ms);
        await key("keyUp", code);
    }
    let taken = 0;
    // Looks at what was measured. It disturbs the frames, so it is for a run of its own.
    async function look(name) {
        if (!values.pictures) return;
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        writeFileSync(join(values.pictures, String(++taken).padStart(2, "0") + "-" + name + ".png"), Buffer.from(data, "base64"));
    }
    const phases = [];
    async function phase(name, run) {
        const from = await now();
        await evaluate(() => { window.probe.peak = window.probe.bytes; });
        await run();
        await look(name);
        const seen = await evaluate(() => ({bytes: window.probe.bytes, peak: window.probe.peak, wasm: window.probe.wasm()}));
        phases.push({name, from, to: await now(), ...seen});
        console.error(name, Math.round(phases.at(-1).to - from) + " ms");
    }

    const stopSampling = values.memory ? await sample(send, now) : () => [];
    await until(({ready}) => ready);
    const opened = await evaluate(() => ({picture: performance.getEntriesByName("game-picture")[0]?.startTime, wasm: window.probe.wasm()}));
    console.log("first picture after", Math.round(opened.picture), "ms");
    // The first press wakes the sound, which costs a long frame of its own.
    await hold("KeyD", 60);
    await phase("page", () => wait(3000));
    for (const n of levels) {
        await phase(n + " begins", async () => {
            await tap(pictures[n - 1]);
            await until(({state}) => state === 1);
            await wait(3500);
        });
        // Whoever holds the button skips the bedtime.
        await phase(n + " bedtime to night", async () => {
            await hold("Space", 3000);
            await wait(1500);
        });
        await phase(n + " played", async () => {
            for (const code of ["KeyD", "KeyS", "KeyA", "KeyW", "KeyD", "KeyS"]) {
                await hold(code, 900);
                await hold("Space", 200);
            }
        });
        await phase(n + " feast", async () => {
            await evaluate(() => window.probe.finish());
            await wait(8000);
        });
        await phase(n + " morning and back", async () => {
            const played = await evaluate(() => window.probe.played);
            await until(seen => seen.played > played + 9.6);
            await wait(1000);
            await hold("Space", 3000);
            await until(({state}) => state === 0, 20);
            await wait(2000);
        });
    }
    const footprints = await stopSampling();
    await finishTrace?.(output);
    const {draws, ticks, done, gaps, triangles, warnings} = await evaluate(() => {
        const {draws, ticks, done, gaps, triangles, warnings} = window.probe;
        return {draws, ticks, done, gaps, triangles, warnings};
    });
    for (const span of phases) {
        summarise(span, {draws, ticks, done, gaps, footprints});
        const counts = (triangles ?? []).filter(([at]) => at > span.from && at <= span.to).map(([, count]) => count);
        if (counts.length) span.triangles = Math.max(...counts);
        console.log(line(span), counts.length ? "| triangles " + (span.triangles / 1e6).toFixed(2) + " M" : "");
    }
    if (warnings.length) console.log("Warnings:", warnings.join("\n"));
    writeFileSync(output, JSON.stringify({phone, opened, phases, warnings}, null, 1));
});
} catch (error) {
    console.log("FAILED " + error.message);
    writeFileSync(output, JSON.stringify({phone: values.phone, failure: error.message}, null, 1));
    process.exitCode = 1;
}
