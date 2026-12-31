// Breaks the real page in Chrome while a map ends and checks that the next one still starts, or that
// the player gets a message and keeps the game. It serves WEB_ROOT itself, so it can fail on demand.
// node sky-post/web/faults-page.mjs [PICTURES_DIR] [name of one fault]
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { ignoreGamepads, withChrome } from "../../engine/web/tools/chrome.mjs";

const root = process.env.WEB_ROOT ?? "build/web";
const [pictures, only] = process.argv.slice(2);
if (pictures) mkdirSync(pictures, {recursive: true});
const types = {".html": "text/html", ".css": "text/css", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm",
    ".wgsl": "text/plain", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg"};
let serve = () => {};
const server = createServer(async (request, response) => {
    const path = request.url.split("?")[0], name = path === "/" ? "index.html" : path.slice(1);
    const verdict = await serve(name);
    if (verdict === "stall") { server.emit("stalled"); return; }
    if (verdict === "drop") return response.destroy();
    if (verdict === "gone" || !/^[\w./-]+$/.test(name) || name.includes("..")) return response.writeHead(404).end();
    try {
        const data = readFileSync(join(root, name));
        if (verdict === "windowed") response.setHeader("Permissions-Policy", "fullscreen=()");
        response.writeHead(200, {"Content-Type": types[extname(name)] ?? "application/octet-stream", "Cache-Control": "no-store"});
        if (verdict === "trickle" || verdict === "partial") {
            // Spread a real download over 28 s, longer than the 25 s without progress allowed at startup.
            const chunk = Math.ceil(data.length / 15);
            for (let at = 0; at < data.length; at += chunk) {
                if (at) await wait(2000);
                if (response.destroyed) return;
                response.write(data.subarray(at, at + chunk));
                if (verdict === "partial") { server.emit("stalled"); return; }
            }
            return response.end();
        }
        response.end(data);
    } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = "http://localhost:" + server.address().port + "/";
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const MAPS = ["islands", "winter", "storm", "roofs", "desert", "forest", "sea", "moon", "circus", "sorting", "mine", "volcano"];

// Runs before the page. `trouble` turns the faults on.
function sabotage() {
    const probe = window.probe = {state: 0, shown: -1, draws: 0, audio: 0, log: [], devices: [], workers: []};
    const trouble = window.trouble = {};
    for (const kind of ["warn", "error"]) {
        const real = console[kind];
        console[kind] = (...words) => { probe.log.push(words.map(word => word?.message ?? String(word)).join(" ")); real(...words); };
    }
    window.Worker = class extends Worker {
        constructor(url, options) {
            super(trouble.noScript ? "/missing.mjs" : url, options);
            probe.workers.push(this);
        }
        postMessage(job, ...rest) {
            if (trouble.mute === "all" || trouble.mute === "build" && job.build || trouble.mute === "paint" && job.paint) return;
            super.postMessage(job, ...rest);
        }
    };
    const request = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
        if (trouble.hangs) {
            trouble.hangs--;
            return new Promise(() => {});
        }
        const device = await request.apply(this, args);
        probe.devices.push(device);
        return device;
    };
    const finished = GPUQueue.prototype.onSubmittedWorkDone;
    GPUQueue.prototype.onSubmittedWorkDone = function () {
        return trouble.stuckQueue === this || trouble.stuckQueues ? new Promise(() => {}) : finished.call(this);
    };
    let hidden = false;
    Object.defineProperty(document, "hidden", {get: () => hidden});
    probe.hide = value => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, [module, {env}]) {
        const {sky_want: want, sky_show: show, engine_host_draw: draw} = env;
        let wanted;
        const instance = new Real(module, {env: {...env,
            sky_want(map, isNow) { if (map >= 0) wanted = map; probe.wanted = [map, isNow]; want(map, isNow); },
            sky_show() { probe.shown = wanted; show(); },
            engine_host_write_audio(at, length) {
                probe.audio += length;
                env.engine_host_write_audio(at, length);
            },
            engine_host_draw(...args) {
                if (trouble.frame) throw Error("Drawing failed inside sky_tick");
                probe.draws++;
                return draw(...args);
            },
        }});
        const exports = {...instance.exports};
        exports.sky_start = (...args) => probe.handle = instance.exports.sky_start(...args);
        exports.sky_tick = (...args) => probe.state = instance.exports.sky_tick(...args);
        probe.finish = () => instance.exports.sky_finish(probe.handle);
        return {exports};
    }});
}

let served = 0;
async function slowly(name) {
    if (!name.endsWith(".webp")) return;
    served++;
    await wait(1500);
}

// Chrome would otherwise take the language of the machine. The save has none, so the browser decides.
const SAID = {
    es: {retry: "Volver a intentar", reload: "Volver a cargar", stopped: "El juego se ha parado.",
        saved: "El juego se ha parado. Tu partida está guardada.",
        notOpened: "No se pudo abrir el correo. Comprueba la conexión e inténtalo de nuevo."},
    en: {retry: "Try again", reload: "Reload", stopped: "The game has stopped.",
        saved: "The game has stopped. Your progress is saved.",
        notOpened: "The mail couldn’t be opened. Check your connection and try again."},
};

// In Spanish unless they say otherwise.
const faults = {
    "Wasm missing at startup": {language: "en", opening: true, serve: name => name === "game.wasm" ? "gone" : undefined},
    "Wasm arrives slowly": {loads: 45, minimum: 25, click: true, serve: name => name === "game.wasm" ? "trickle" : undefined},
    "Wasm stops mid-download": {opening: true, stalled: true, serve: name => name === "game.wasm" ? "partial" : undefined},
    "Game module missing at startup": {opening: true, serve: name => name === "game.mjs" ? "gone" : undefined},
    "Entry script stalls": {opening: true, stalled: true, serve: name => name === "main.mjs" ? "stall" : undefined},
    "Retry script stalls": {loads: 15, serve: name => name === "retry.js" ? "stall" : undefined},
    "GPU never opens": {language: "en", opening: true, before: () => { trouble.hangs = 1; }},
    "GPU lost before the first save": {atTitle: true},
    "Full screen blocked on desktop": {windowed: true},
    "Frame throws during play": {language: "en", frame: true},
    "Another tab is saving": {saving: true},
    "nothing": {},
    "build worker never answers": {during: () => { trouble.mute = "build"; }},
    "picture worker never answers": {during: () => { trouble.mute = "paint"; }},
    "neither worker answers": {during: () => { trouble.mute = "all"; }},
    "worker script gone": {during: () => { trouble.noScript = true; }},
    "workers killed by the browser": {during: () => { setTimeout(() => probe.workers.forEach(worker => worker.terminate()), 60); }},
    "slow network": {serve: slowly, limit: 90, waits: true},
    "downloads fail for 5 s": {serve: (() => { let from; return name => {
        if (!name.endsWith(".webp")) return;
        from ??= Date.now();
        return Date.now() - from < 5000 ? "drop" : undefined;
    }; })()},
    "GPU lost at the delivery": {during: () => { probe.devices.at(-1).destroy(); }},
    "GPU lost while the game waits": {serve: slowly, limit: 90, waits: true, waiting: () => { probe.devices.at(-1).destroy(); }},
    "picture worker killed while the game waits": {serve: slowly, limit: 90, waits: true, waiting: () => { probe.workers.forEach(worker => worker.terminate()); }},
    "tab hidden while the game waits": {serve: slowly, limit: 90, waits: true, waiting: () => { probe.hide(true); setTimeout(() => probe.hide(false), 5000); }},
    "GPU lost and slow to come back": {during: () => { trouble.hangs = 1; probe.devices.at(-1).destroy(); }},
    "GPU out of memory with two maps": {during: () => { setTimeout(() => probe.devices.at(-1).dispatchEvent(
        new GPUUncapturedErrorEvent("uncapturederror", {error: new GPUOutOfMemoryError("not enough memory")})), 300); }},
    "GPU never finishes a frame": {during: () => { trouble.stuckQueue = probe.devices.at(-1).queue; }},
    "tab hidden in the middle": {during: () => { setTimeout(() => probe.hide(true), 200); setTimeout(() => probe.hide(false), 7000); }},
    "pictures gone for good": {serve: name => name.endsWith(".webp") ? "gone" : undefined, ends: true, limit: 60},
    "GPU gone for good": {during: () => { trouble.hangs = 100; probe.devices.at(-1).destroy(); }, ends: true, limit: 60},
    "every GPU gets stuck": {language: "en", during: () => { trouble.stuckQueues = true; }, ends: true, limit: 60},
};
const abandoned = "Stalled pictures of an abandoned map";
const back = "Back after reloading from pause";
const styles = "Phone stylesheet missing";
const release = "Finger lifted after leaving controls";
const doubleTap = "Double tap while the seat picker loads";
const waitingMenu = "Menu over a slow map";
const tablet = "Play by touch on a tablet";
const interrupted = "Release interrupted touches in portrait";
const phones = [back, styles, release, doubleTap, waitingMenu, tablet, interrupted];
if (only) assert.ok(faults[only] || only.startsWith("six maps") || only === abandoned || phones.includes(only),
    "Choose one of: " + [...Object.keys(faults), abandoned, ...phones].join(", "));

await withChrome(async ({tab, evaluate, open, events}) => {
    await ignoreGamepads(tab);
    await tab("Emulation.setDeviceMetricsOverride", {width: 1280, height: 720, deviceScaleFactor: 1, mobile: false});
    const userAgent = await evaluate(() => navigator.userAgent);
    let said, language;
    async function browseIn(tag) {
        language = tag;
        said = SAID[tag];
        await tab("Emulation.setUserAgentOverride", {userAgent, acceptLanguage: tag});
    }
    await browseIn("es");
    const HEADER = "correo-del-cielo 1\n";
    const book = JSON.stringify([...MAPS.map((_, n) => HEADER + (n ? "" : "letters 5\n")), HEADER + "map islands\nbegun 1\nseen 1\n"]);
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + sabotage + ")(); if (!localStorage.length) localStorage.setItem('correo-del-cielo.v1', " + JSON.stringify(book) + ")"});
    const see = () => evaluate(() => ({language: document.documentElement.lang, state: probe.state, playing: history.state?.playing, shown: probe.shown, draws: probe.draws, wanted: probe.wanted, log: probe.log, message: document.querySelector("main").hidden ? "" : document.querySelector("p").textContent,
        button: document.querySelector("a").hidden ? "" : document.querySelector("a").textContent, href: document.querySelector("a").href, notice: !document.querySelector("#wait").hidden}));
    const keys = {Space: " ", Enter: "Enter", Escape: "Escape", KeyA: "a", KeyS: "s", KeyD: "d", KeyF: "f", KeyW: "w"};
    async function press(code, held = 60) {
        await tab("Input.dispatchKeyEvent", {type: "rawKeyDown", code, key: keys[code]});
        await wait(held);
        await tab("Input.dispatchKeyEvent", {type: "keyUp", code, key: keys[code]});
        await wait(80);
    }
    async function until(test, seconds, act = () => wait(50)) {
        for (const end = Date.now() + seconds * 1000; Date.now() < end;) {
            const seen = await see();
            if (test(seen)) {
                assert.equal(seen.language, language);
                return seen;
            }
            await act();
        }
        const {data} = await tab("Page.captureScreenshot", {format: "png"});
        if (pictures) writeFileSync(join(pictures, "stuck.png"), Buffer.from(data, "base64"));
        throw Error("Stuck: " + JSON.stringify(await see()));
    }
    async function start(url) {
        await open(url);
        await until(({message}) => !message, 40);
        let n = 0;
        return until(({state}) => state === 1, 40, () => press(n++ % 2 ? "Enter" : "Space"));
    }

    async function retryOpening(fault) {
        if (fault.serve) serve = fault.serve;
        const script = fault.before && await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + fault.before + ")()"});
        if (fault.stalled) {
            const stalled = once(server, "stalled", {signal: AbortSignal.timeout(6000)});
            await tab("Page.enable");
            await tab("Page.navigate", {url: address});
            await stalled;
        } else await open(address);
        if (script) await tab("Page.removeScriptToEvaluateOnNewDocument", script);
        const seen = await until(seen => seen.button, 35);
        assert.equal(seen.button, said.retry);
        if (fault.serve && !fault.stalled) assert.equal(seen.message, said.notOpened);
        await retryWithEnter();
    }

    async function retryWithEnter() {
        assert.ok(await evaluate(() => document.activeElement === document.querySelector("a")));
        serve = () => {};
        const loaded = once(events, "Page.loadEventFired", {signal: AbortSignal.timeout(6000)});
        await tab("Input.dispatchKeyEvent", {type: "keyDown", code: "Enter", key: "Enter", windowsVirtualKeyCode: 13, text: "\r"});
        await tab("Input.dispatchKeyEvent", {type: "keyUp", code: "Enter", key: "Enter"});
        await loaded;
        await until(seen => seen.draws && !seen.message, 40);
    }

    let failures = 0;
    for (const [name, fault] of Object.entries(faults)) {
        if (only && only !== name) continue;
        try {
            serve = () => {};
            await evaluate(() => localStorage.clear()).catch(() => {});
            await browseIn(fault.language ?? "es");
            if (fault.windowed) {
                serve = file => file === "index.html" ? "windowed" : undefined;
                await open(address);
                const title = await until(seen => !seen.message && seen.draws > 10, 40);
                await press("KeyF");
                await until(seen => seen.draws > title.draws + 10, 5);
                assert.ok(await evaluate(() => {
                    const note = document.querySelector("#fullscreen");
                    const rect = note.getBoundingClientRect();
                    return !document.fullscreenElement && note.textContent && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight;
                }), "the player must see why F did nothing");
                console.log("ok   " + name);
                continue;
            }
            if (fault.loads) {
                serve = fault.serve;
                const from = Date.now();
                await open(address);
                if (fault.click) {
                    // Someone playing with a controller may only click once, on the loading screen.
                    assert.ok((await see()).message);
                    for (const type of ["mousePressed", "mouseReleased"]) {
                        await tab("Input.dispatchMouseEvent", {type, button: "left", clickCount: 1, x: 640, y: 360});
                    }
                }
                const seen = await until(seen => seen.button || !seen.message && seen.draws > 15, fault.loads);
                assert.equal(seen.button, "", seen.message);
                if (fault.minimum) assert.ok(Date.now() - from > fault.minimum * 1000);
                if (fault.click) assert.ok(await evaluate(() => probe.audio > 0), "the first click must unlock sound");
                console.log("ok   " + name);
                continue;
            }
            if (fault.frame) {
                await start(address);
                await evaluate(() => {
                    probe.errors = [];
                    window.addEventListener("error", event => probe.errors.push(event.error?.stack ?? event.message));
                    window.addEventListener("unhandledrejection", event => probe.errors.push(String(event.reason)));
                    trouble.frame = true;
                });
                const seen = await until(seen => seen.button, 5);
                assert.ok(seen.log.includes("Drawing failed inside sky_tick"));
                assert.equal(seen.message, said.saved);
                assert.equal(seen.button, said.reload);
                assert.deepEqual(await evaluate(() => probe.errors), []);
                await retryWithEnter();
                console.log("ok   " + name);
                continue;
            }
            if (fault.saving) {
                await open(address);
                await until(seen => !seen.message && seen.draws > 15, 40);
                const key = "correo-del-cielo.v1";
                const before = await evaluate(key => localStorage.getItem(key), key);
                for (let n = 0; n < 5; n++) await press("KeyS");
                await press("Space");
                await press("KeyA");
                // Chrome can deliver another window's earlier write just after ours.
                const saved = await evaluate((key, oldValue, header) => {
                    const row = JSON.parse(oldValue);
                    row[0] = header + "place 4790\nletters 63\neffects 8\n";
                    const newValue = JSON.stringify(row);
                    window.dispatchEvent(new StorageEvent("storage", {key, oldValue, newValue, storageArea: localStorage}));
                    return JSON.parse(localStorage.getItem(key))[0];
                }, key, before, HEADER);
                assert.match(saved, /\nplace 4790\n/);
                assert.match(saved, /\nmusic 9\neffects 8\n/);
                console.log("ok   " + name);
                continue;
            }
            if (fault.atTitle) {
                const script = await tab("Page.addScriptToEvaluateOnNewDocument", {source: "localStorage.clear()"});
                await open(address);
                await tab("Page.removeScriptToEvaluateOnNewDocument", script);
                await tab("Page.bringToFront");
                await until(seen => !seen.message && seen.draws > 15, 40);
                assert.equal(await evaluate(() => localStorage.length), 0);
                await press("KeyF", 150);
                assert.ok(await evaluate(() => !!document.fullscreenElement), JSON.stringify(await see()));
                for (let n = 0; n < 4; n++) {
                    const before = (await see()).draws;
                    await evaluate(() => probe.devices.at(-1).destroy());
                    await until(seen => seen.button || seen.draws > before + 3, 10);
                }
                const seen = await until(seen => seen.button, 10);
                assert.equal(seen.message, said.stopped);
                assert.ok(await evaluate(() => document.fullscreenElement.contains(document.querySelector("main"))),
                    "the retry link is behind the full-screen canvas");
                assert.ok(await evaluate(() => document.activeElement === document.querySelector("a")));
                await evaluate(() => document.exitFullscreen());
                console.log("ok   " + name);
                continue;
            }
            if (fault.opening) {
                await retryOpening(fault);
                console.log("ok   " + name);
                continue;
            }
            await start(address);
            const kept = await evaluate(() => localStorage.getItem("correo-del-cielo.v1"));
            await wait(1000);
            serve = fault.serve ?? serve;
            if (fault.during) await evaluate(fault.during);
            await evaluate(() => probe.finish());
            const from = Date.now();
            const limit = fault.limit ?? 45;
            // People press until something happens, and hold the button to skip the scenes.
            let isTold = false, sawNotice = false, hasWaited = false;
            served = 0;
            const seen = await until(seen => {
                sawNotice ||= seen.notice;
                hasWaited ||= seen.wanted[1] === 1;
                return seen.button || seen.shown === 1 && seen.state === 1;
            }, limit, async () => {
                await press("Space", 1600);
                if (fault.waiting && !isTold && (await see()).wanted[1] === 1) { isTold = true; await evaluate(fault.waiting); }
            });
            const seconds = ((Date.now() - from) / 1000).toFixed(1);
            if (fault.waiting) assert.ok(isTold, "the fault never happened");
            if (fault.waits) assert.ok(hasWaited && served > 10, "nothing was slow: " + served);
            if (fault.ends) {
                assert.equal(seen.button, said.reload, JSON.stringify(seen));
                assert.equal(seen.message, said.saved);
                if (pictures) {
                    const {data} = await tab("Page.captureScreenshot", {format: "png"});
                    writeFileSync(join(pictures, name.replaceAll(" ", "-") + ".png"), Buffer.from(data, "base64"));
                }
                const now = JSON.parse(await evaluate(() => localStorage.getItem("correo-del-cielo.v1")));
                assert.match(now[0], /letters (5|7|13|15|21|29|31|37|39|45|47|53|55|61|63)\n/, "letters were lost: " + now[0]);
                serve = () => {};
                const again = await start(seen.href);
                assert.ok(again.shown === 0 || again.shown === 1, "the button does not lead back to the game");
            } else {
                assert.equal(seen.message, "");
                const later = (await wait(1000), await see());
                assert.ok(later.draws > seen.draws + 10, "the new map does not move");
                assert.ok(!later.notice, "the notice stayed");
            }
            assert.ok(kept);
            console.log("ok   " + name.padEnd(44) + seconds.padStart(5) + " s" + (sawNotice ? "  notice" : "") + (seen.log.length ? "  | " + [...new Set(seen.log)].slice(-2).join(" / ").slice(0, 110) : ""));
        } catch (error) {
            failures++;
            console.log("FAIL " + name + "\n     " + error.message.slice(0, 700));
        }
    }
    await browseIn("es");
    const switching = "six maps in a row on a slow network";
    if (!only || only === switching) {
        await start(address);
        await tab("Page.reload");
        await wait(500);
        await until(({message}) => !message, 40);
        await press("Escape");
        await wait(1200);
        for (let n = 0; n < 3; n++) await press("KeyS");
        await press("Space");
        await wait(800);
        serve = async name => { if (name.endsWith(".webp")) await wait(300); };
        for (let n = 0; n < 6; n++) { await press("KeyD"); await wait(250 + n * 130); }
        const {wanted} = await see();
        const at = wanted[0] >= 0 ? wanted[0] : (await see()).shown;
        const from = Date.now();
        const seen = await until(seen => seen.shown === at && seen.wanted[1] === 0, 60).catch(error => { failures++; console.log("FAIL " + switching + error.message); });
        if (seen) console.log("ok   " + switching.padEnd(44) + ((Date.now() - from) / 1000).toFixed(1).padStart(5) + " s  arrived at " + MAPS[at]);
    }
    if (!only || only === abandoned) {
        serve = () => {};
        await openSave(book);
        for (let n = 0; n < 3; n++) await press("KeyS");
        await press("Space");
        // Winter fills every HTTP connection. None of its stamps is needed on the ship.
        let stalled = 0;
        serve = name => {
            if (!name.startsWith("art/stamp-winter-")) return;
            stalled++;
            return "stall";
        };
        await press("KeyD");
        await until(seen => seen.wanted[0] === 1 && stalled >= 6, 10);
        await press("KeyD");
        await until(seen => seen.shown === 2 && seen.wanted[1] === 0, 10);
        console.log("ok   " + abandoned);
    }
    if (!only || phones.includes(only)) {
        await tab("Emulation.setDeviceMetricsOverride", {width: 667, height: 375, screenWidth: 667, screenHeight: 375,
            deviceScaleFactor: 1, mobile: true});
        await tab("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5});
    }
    if (!only || only === styles) {
        serve = name => name.endsWith(".css") ? "gone" : undefined;
        await open(address);
        await until(seen => !seen.message && seen.draws > 10, 40);
        assert.equal(await evaluate(() => document.elementFromPoint(333, 108).id), "paper",
            "taps on a carrier must reach the menu");
        console.log("ok   " + styles);
    }
    if (!only || only === release) {
        serve = () => {};
        await open(address);
        await until(seen => !seen.message && seen.draws > 10, 40);
        // Controls is the last row.
        await press("KeyW");
        await press("Space");
        const controls = await until(seen => seen.playing, 5);
        const hold = (x, y) => tab("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]});
        const lift = () => tab("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        await hold(560, 33);
        await tab("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{x: 65, y: 33}]});
        await lift();
        const swiped = await until(seen => seen.draws > controls.draws + 10, 5);
        assert.ok(swiped.playing, "swiping across to Back must not tap it");
        // Hold the paper where the title's first row will be.
        await hold(350, 112);
        await press("Escape");
        const title = await until(seen => !seen.playing, 5);
        await lift();
        const lifted = await until(seen => seen.draws > title.draws + 5, 5);
        assert.ok(!lifted.playing, "lifting a finger on the new page must not start a game");
        await hold(350, 112);
        await lift();
        await until(seen => seen.playing, 5);
        console.log("ok   " + release);
    }
    if (!only || only === back) {
        serve = () => {};
        await open(address + "?previous");
        await start(address);
        await press("Escape");
        await until(seen => seen.state === 0 && seen.playing, 5);
        const loaded = once(events, "Page.loadEventFired", {signal: AbortSignal.timeout(10000)});
        await tab("Page.reload");
        await loaded;
        await until(seen => !seen.message && seen.draws > 10, 40);
        assert.ok(!await evaluate(() => history.state?.playing), "a stale play entry swallows Back on the title");
        // Forward can revisit the same marker without reloading the document.
        const forward = once(events, "Page.navigatedWithinDocument", {signal: AbortSignal.timeout(6000)});
        await evaluate(() => history.forward());
        await forward;
        await until(seen => !seen.playing, 5);
        const left = once(events, "Page.frameNavigated", {signal: AbortSignal.timeout(6000)});
        await evaluate(() => history.back());
        const [{frame}] = await left;
        assert.equal(frame.url, address + "?previous");
        console.log("ok   " + back);
    }
    async function openSave(save) {
        const seed = await tab("Page.addScriptToEvaluateOnNewDocument",
            {source: "localStorage.setItem('correo-del-cielo.v1', " + JSON.stringify(save) + ")"});
        await open(address);
        await tab("Page.removeScriptToEvaluateOnNewDocument", seed);
        await until(seen => !seen.message && seen.draws > 10, 40);
    }
    if (!only || only === doubleTap) {
        let delayed = 0;
        serve = async name => {
            if (!name.startsWith("art/device-")) return;
            delayed++;
            await wait(2600);
        };
        await openSave(book.replace("letters 5", "place 800\\nsolo 0\\nletters 5"));
        // Continue and Olmo's card share this point on the small screen.
        const tap = async () => {
            await tab("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x: 350, y: 112}]});
            await tab("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        };
        await tap();
        await until(seen => seen.playing && delayed, 5);
        await tap();
        await wait(3000);
        await press("Space"); // Pía joins with the keyboard.
        await wait(2300);
        assert.equal((await see()).state, 0, "a second tap on Continue picked an invisible seat");
        await tap();
        await until(seen => seen.state === 1, 5);
        console.log("ok   " + doubleTap);
    }
    if (!only || only === waitingMenu) {
        serve = () => {};
        const winter = JSON.parse(book);
        winter[1] += "place 324\nsolo 1\nletters 1\n";
        winter[MAPS.length] = HEADER + "map winter\nbegun 1\nseen 3\n";
        await openSave(JSON.stringify(winter));
        let resume;
        const pending = new Promise(resolve => { resume = resolve; });
        serve = name => name.endsWith(".webp") ? pending : undefined;
        try {
            await press("Space");
            await press("Space");
            const waiting = await until(seen => seen.state === 1 && seen.notice, 12);
            assert.notEqual(await evaluate(() => document.elementFromPoint(333, 325).id), "wait",
                "the notice must never intercept taps");
            await evaluate(() => history.back());
            const paused = await until(seen => seen.state === 0 && seen.draws > waiting.draws + 5, 5);
            assert.ok(!paused.notice, "the loading notice covers active menu buttons");
            await press("Escape");
            await until(seen => seen.state === 1 && seen.notice, 5);
        } finally { resume(); }
        await until(seen => seen.state === 1 && seen.shown === 1 && !seen.notice, 25);
        console.log("ok   " + waitingMenu);
    }
    if (!only || only === tablet) {
        serve = () => {};
        await tab("Emulation.setDeviceMetricsOverride", {width: 1280, height: 800, screenWidth: 1280, screenHeight: 800,
            deviceScaleFactor: 1, mobile: true});
        // A controller connected to the machine running the test must not claim a seat on the emulated tablet.
        const plugged = await tab("Page.addScriptToEvaluateOnNewDocument", {source:
            "Navigator.prototype.getGamepads = () => [{connected:true, index:0, id:'USB Pad', mapping:'standard', axes:[0,0], buttons:[]}]"});
        await openSave(book.replace("letters 5", "meter 1\\nplace 800\\nsolo 1\\nletters 5"));
        await tab("Page.removeScriptToEvaluateOnNewDocument", plugged);
        const tap = async (x, y) => {
            await tab("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]});
            await tab("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        };
        await tap(800, 315); // Continue
        const joined = await until(seen => seen.state === 1, 5);
        assert.ok(await evaluate(() => document.querySelector("#touch [data-action=jump]")?.offsetWidth >= 48));
        await tab("Emulation.setDeviceMetricsOverride", {width: 800, height: 1280, screenWidth: 800, screenHeight: 1280,
            deviceScaleFactor: 1, mobile: true});
        await until(seen => seen.draws > joined.draws + 10, 5);
        assert.deepEqual(await evaluate(() => {
            const canvas = document.querySelector("canvas");
            return [canvas.width, canvas.height];
        }), [1280, 800], "a sideways tablet still draws in landscape");
        // A phone can lose most of its height to browser bars while the game is open.
        for (const height of [224, 204, 240, 320]) {
            await tab("Emulation.setDeviceMetricsOverride", {width: 568, height, screenWidth: 568, screenHeight: 320,
                deviceScaleFactor: 1, mobile: true});
            const buttons = await evaluate(() => [...document.querySelectorAll("#touch button:not([hidden])")].map(b => {
                const {x, y, width, height} = b.getBoundingClientRect();
                return {name: b.dataset.action, x: x + width / 2, y: y + height / 2, r: width / 2};
            }));
            assert.equal(buttons.length, 8);
            for (const a of buttons) for (const b of buttons) {
                if (a.name >= b.name) continue;
                assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r, `${a.name} covers ${b.name} at ${height}px`);
            }
            const stick = buttons.find(b => b.name === "move");
            assert.ok(stick.y - stick.r > 114, "stick covers the letter and stamp counts");
        }
        // A detachable keyboard can disappear without a disconnect event.
        const turned = await see();
        await until(seen => seen.state === 1 && seen.draws > turned.draws + 12, 5);
        await press("KeyD", 180);
        const remaining = await evaluate(() => [...document.querySelectorAll("#touch button")].filter(b => b.offsetWidth).map(b => {
            const rect = b.getBoundingClientRect();
            return {name: b.dataset.action, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2};
        }));
        assert.deepEqual(remaining.map(button => button.name), ["pause"], "no way back to touch after removing the keyboard");
        const [pause] = remaining;
        await tap(pause.x, pause.y);
        await until(seen => seen.state === 0, 5);
        const bottom = await evaluate(() => {
            const view = document.querySelector("#view");
            return view.offsetTop + view.clientHeight;
        });
        assert.ok(bottom <= 320 - 24, "the menu scrolls behind the frame counter");
        console.log("ok   " + tablet);
    }
    if (!only || only === interrupted) {
        serve = () => {};
        const resize = (width, height) => tab("Emulation.setDeviceMetricsOverride",
            {width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 1, mobile: true});
        await resize(667, 375);
        // Lose the pointer stream as a sheet slides in over the browser. The browser
        // still knows about its live touches and releases its captures underneath.
        function interrupt() {
            window.missed = [];
            window.addEventListener("touchstart", event => { window.live = [...event.touches]; }, true);
            for (const type of ["pointermove", "pointerup", "pointercancel", "lostpointercapture", "touchend", "touchcancel"]) {
                window.addEventListener(type, event => {
                    if (missed.includes(type)) event.stopImmediatePropagation();
                }, true);
            }
        }
        const enabled = await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + interrupt + ")()"});
        await openSave(book.replace("letters 5", "place 2154\\nsolo 1\\nrun-letters 5\\nletters 5"));
        await tab("Page.removeScriptToEvaluateOnNewDocument", enabled);
        const touch = (type, ...touchPoints) => tab("Input.dispatchTouchEvent", {type, touchPoints});
        await touch("touchStart", {x: 350, y: 112});
        await touch("touchEnd");
        const joined = await until(seen => seen.state === 1, 5);
        await resize(375, 667);
        await until(seen => seen.draws > joined.draws + 12, 5);
        const centres = () => evaluate(() => Object.fromEntries([...document.querySelectorAll("#touch button")].map(b => {
            const rect = b.getBoundingClientRect();
            return [b.dataset.action, {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2}];
        })));
        const buttons = await centres();
        const right = {...buttons.move, y: buttons.move.y + 20, id: 1};
        const held = () => evaluate(() => {
            const stick = document.querySelector("#touch [data-action=move] svg");
            const shift = new DOMMatrix(getComputedStyle(stick).transform);
            return [Math.sign(Math.round(shift.e)) || 0, Math.sign(Math.round(shift.f)) || 0,
                ...[...document.querySelectorAll("#touch .held")].map(b => b.dataset.action)];
        });
        await evaluate(() => { missed = ["pointerup", "pointercancel", "lostpointercapture"]; });
        await touch("touchStart", right, {...buttons.brace, id: 2});
        assert.deepEqual(await held(), [1, 0, "brace"], "down in portrait moves right in the game");
        // Only the thumb on the anchor remains. Touch identifiers and pointer ids differ.
        await evaluate(() => window.dispatchEvent(new TouchEvent("touchend", {
            touches: live.filter(t => t.target.dataset.action === "brace"),
            changedTouches: live.filter(t => t.target.dataset.action === "move"),
        })));
        assert.deepEqual(await held(), [0, 0, "brace"], "release just the missing thumb");
        await touch("touchEnd");
        assert.deepEqual(await held(), [0, 0], "the last touch ended but the stick or anchor stayed down");
        await evaluate(() => { missed.push("touchend", "touchcancel"); });
        await touch("touchStart", right, {...buttons.jump, id: 2}, {...buttons.reel, id: 3});
        assert.deepEqual(await held(), [1, 0, "jump", "reel"]);
        await touch("touchCancel");
        const lifted = await see();
        await until(seen => seen.draws > lifted.draws + 2, 5);
        assert.deepEqual(await held(), [0, 0], "the browser released capture without sending the end events");
        await touch("touchStart", right);
        await evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide", {persisted: true})));
        assert.deepEqual(await held(), [0, 0], "the stick stayed down on pagehide");
        await touch("touchEnd");
        await evaluate(() => { missed = ["pointermove"]; });
        await touch("touchStart", right);
        await touch("touchMove", {...right, y: right.y - 44});
        assert.deepEqual(await held(), [-1, 0], "the stick must follow a touch that moved without a pointer event");
        await evaluate(() => { missed = []; });
        const turning = await see();
        await resize(375, 810);
        await until(seen => seen.draws > turning.draws + 8, 5);
        await touch("touchMove", {...(await centres()).move, id: 1});
        assert.deepEqual(await held(), [0, 0], "browser bars moved the centre under a finger");
        await touch("touchEnd");
        console.log("ok   " + interrupted);
    }
    if (failures) throw Error(failures + " faults leave the game stuck");
});
server.close();
