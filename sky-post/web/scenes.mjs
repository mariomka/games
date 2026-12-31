// Measures the real page while maps end, stories play and pages open. Run against a served build.
// WEB_PORT=18990 node sky-post/web/scenes.mjs OUTPUT.json [--phone] [--trace] [--memory] [--pictures DIR] [--rounds 2] [--only winter|pages]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ignoreGamepads, withChrome } from "../../engine/web/tools/chrome.mjs";
import { emulate, injected, line, sample, summarise, trace, watch } from "../../engine/web/tools/probe.mjs";

const output = process.argv[2];
if (!output?.endsWith(".json")) throw Error("Choose a .json file for the results");
const has = name => process.argv.includes(name);
const after = name => has(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const phone = has("--phone"), traced = has("--trace"), rounds = Number(after("--rounds") ?? 1);
const address = "http://localhost:" + (process.env.WEB_PORT ?? "18996") + "/";
const maps = ["islands", "winter", "storm", "roofs", "desert", "forest", "sea", "moon", "circus", "sorting", "mine", "volcano"];
const first = Math.max(0, maps.indexOf(after("--only")));
const pages = !has("--only") || after("--only") === "pages";
const count = !has("--only") ? maps.length : after("--only") === "pages" ? 0 : 1;
const pictures = after("--pictures");
if (pictures) mkdirSync(pictures, {recursive: true});

// Whether the saved story has the last of the sixteen scenes.
function hasSeenAll() {
    const story = JSON.parse(localStorage.getItem("correo-del-cielo.v1") ?? "[]").at(-1) ?? "";
    return !!(Number(/^seen (\d+)$/m.exec(story)?.[1]) >> 15 & 1);
}

// The pages of the menu and the maps, on top of what every game is watched for.
function watchMaps(maps) {
    const probe = window.probe;
    Object.assign(probe, {chapter: "", chapters: [], late: []});
    // A page that was written but whose pictures are not there yet.
    let isPageDue = false, wanted;
    const copy = GPUQueue.prototype.copyExternalImageToTexture;
    GPUQueue.prototype.copyExternalImageToTexture = function (from, ...rest) {
        if (from.source instanceof OffscreenCanvas) isPageDue = false;
        return copy.call(this, from, ...rest);
    };
    probe.count = () => { if (isPageDue) probe.late.push(performance.now()); };
    probe.extend = ({engine_host_write: write, sky_want: want, sky_show: show}) => ({
        engine_host_write(...args) {
            isPageDue = true;
            write(...args);
        },
        sky_want(map, isNow) {
            wanted = maps[map];
            want(map, isNow);
        },
        sky_show() {
            probe.chapter = wanted;
            probe.chapters.push([performance.now(), wanted]);
            show();
        },
    });
}

try { await withChrome(async ({send, tab, evaluate, open, events}) => {
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await ignoreGamepads(tab);
    await emulate(tab, phone);
    const finishTrace = traced ? await trace(send, events) : undefined;
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: injected(watch, traced, "sky") + injected(watchMaps, maps)});
    const HEADER = "correo-del-cielo 1\n";
    const story = HEADER + "map " + maps[first] + "\nbegun 1\nseen 1\n";
    await tab("Page.addScriptToEvaluateOnNewDocument", {source:
        "if (!localStorage.length) localStorage.setItem('correo-del-cielo.v1', " + JSON.stringify(JSON.stringify([
            ...maps.map(() => HEADER + "letters 63\nstamps 1023\n"), story])) + ")"});
    await open(address);

    const keys = {Space: " ", Enter: "Enter", Escape: "Escape", KeyS: "s", KeyD: "d", KeyW: "w"};
    async function press(code, held = 70) {
        const key = {code, key: keys[code]};
        await tab("Input.dispatchKeyEvent", {type: "rawKeyDown", ...key});
        await wait(held);
        await tab("Input.dispatchKeyEvent", {type: "keyUp", ...key});
        await wait(120);
    }
    const now = () => evaluate(() => performance.now());
    const state = () => evaluate(() => {
        const cover = document.querySelector("main"), {state, chapter, draws, errors, played} = window.probe;
        if (errors.length || document.querySelector("a:not([hidden])")) throw Error("The game failed: " + errors + cover.textContent);
        return {state, chapter, played, ready: cover.hidden, draws: draws.length};
    });
    async function until(test, seconds = 60) {
        for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
            const seen = await state();
            if (test(seen)) return seen;
            await wait(50);
        }
        throw Error("Nothing happened in " + seconds + " s: " + JSON.stringify({...await state(), warnings: await evaluate(() => window.probe.warnings)}));
    }
    let taken = 0;
    // Looks at what was measured. It disturbs the frames, so it is for a run of its own.
    async function look(name) {
        if (!pictures) return;
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        writeFileSync(join(pictures, String(++taken).padStart(2, "0") + "-" + name + ".png"), Buffer.from(data, "base64"));
    }
    const phases = [];
    async function phase(name, run) {
        const from = await now();
        const chapterAtStart = (await state()).chapter;
        await evaluate(() => { window.probe.peak = window.probe.bytes; });
        await run(chapterAtStart);
        const {bytes, peak, wasm} = await evaluate(() => ({bytes: window.probe.bytes, peak: window.probe.peak, wasm: window.probe.wasm()}));
        phases.push({name, from, to: await now(), bytes, peak, wasm});
        console.error(name, Math.round(phases.at(-1).to - from) + " ms");
    }
    async function play() {
        for (let n = 0; n < 40 && (await state()).state !== 1; n++) await press(n % 2 ? "Enter" : "Space", 40);
        await until(seen => seen.state === 1);
    }

    // What the operating system charges to the page and to Chrome's GPU process. Asking takes time
    // from both, so no frame times come from such a run.
    const stopSampling = has("--memory") ? await sample(send, now) : () => [];

    await until(seen => seen.ready);
    await wait(1000);
    for (let round = 1; count && round <= rounds; round++) {
        if (round > 1) await press("KeyS");
        await play();
        for (let n = first; n < first + count; n++) {
            await wait(1500);
            await phase("round " + round + ": " + maps[n] + " to " + (maps[n + 1] ?? "title"), async chapter => {
                await evaluate(() => window.probe.finish());
                // The end page takes no press for a while of game time, and a stall counts little there.
                const played = await evaluate(() => window.probe.played);
                await until(seen => seen.played > played + 2.2);
                await press("Space");
                if (maps[n + 1]) await until(seen => seen.state === 1 && seen.chapter === maps[n + 1], 120);
                else {
                    // The last scene plays on the islands too, and is written down when the title comes.
                    await until(seen => seen.chapter !== chapter, 120);
                    for (const end = Date.now() + 120000; !await evaluate(hasSeenAll);) {
                        if (Date.now() > end) throw Error("The last scene did not end");
                        await wait(50);
                    }
                }
                await wait(1500);
            });
        }
    }
    if (pages) {
        // The first key wakes the sound, which costs a long frame of its own. It also leaves the seats.
        await press("Escape");
        await wait(1500);
        for (let n = 0; n < 3; n++) await press("KeyS");
        await look("title");
        await phase("map selector", async () => {
            await press("Space");
            const shown = new Set();
            for (let n = 0; n < maps.length; n++) {
                await wait(1500);
                await look("maps");
                shown.add((await state()).chapter);
                await press("KeyD");
            }
            if (shown.size !== maps.length) throw Error("The selector showed only " + [...shown]);
            await wait(1500);
            await press("Escape");
            await wait(1500);
        });
        for (let n = 0; n < 4; n++) await press("KeyS");
        await press("Space");
        await look("keepsakes");
        for (const name of ["letters", "album"]) {
            await phase(name, async () => {
                await press("Space");
                for (let n = 0; n < 8; n++) { await wait(500); if (n % 4 === 0) await look(name); await press("KeyD"); }
                await press("Escape");
                await wait(500);
            });
            await look("keepsakes");
            await press("KeyS");
        }
    }
    const footprints = await stopSampling();
    await finishTrace?.(output);
    const {draws, ticks, done, gaps, late, chapters} = await evaluate(() => {
        const {draws, ticks, done, gaps, late, chapters} = window.probe;
        return {draws, ticks, done, gaps, late, chapters};
    });
    for (const span of phases) {
        summarise(span, {draws, ticks, done, gaps, footprints});
        span.late = late.filter(at => at > span.from && at <= span.to).map(at => Math.round(at - span.from));
        console.log(line(span), "| frames with a late page", span.late.length);
    }
    writeFileSync(output, JSON.stringify({phone, phases, chapters, footprints}, null, 1));
});
} catch (error) {
    console.log("FAILED " + error.message);
    writeFileSync(output, JSON.stringify({phone, failure: error.message}, null, 1));
    process.exitCode = 1;
}
