// Plays the built page in a headless Chrome of its own, with fingers, keys or a pretended controller.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ignoreGamepads, withChrome } from "../../engine/web/tools/chrome.mjs";

export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function serving(run) {
    const port = process.env.WEB_PORT ?? "18991";
    const server = spawn("node", ["engine/web/tools/serve.mjs", "--root", process.env.WEB_ROOT ?? "build/quiz-web", "--port", port], {stdio: ["ignore", "pipe", "inherit"]});
    await Promise.race([once(server.stdout, "data"), once(server, "exit").then(() => { throw Error("The build cannot be served on port " + port); })]);
    try {
        return await run("http://localhost:" + port + "/");
    } finally {
        server.kill();
    }
}

// Runs before the page. It keeps what the game says and changes none of it.
function watch() {
    const probe = window.probe = {log: [], draws: 0, devices: [], pads: []};
    for (const kind of ["warn", "error"]) {
        const real = console[kind];
        console[kind] = (...words) => { probe.log.push(words.map(word => word?.message ?? String(word)).join(" ")); real(...words); };
    }
    window.addEventListener("error", event => probe.log.push(event.message));
    Object.defineProperty(navigator, "getGamepads", {configurable: true, value: () => probe.pads});
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
        const device = await ask.apply(this, args);
        probe.devices.push(device);
        return device;
    };
    const start = window.AudioBufferSourceNode?.prototype.start;
    if (start) AudioBufferSourceNode.prototype.start = function (...args) { probe.sounds = (probe.sounds ?? 0) + 1; return start.apply(this, args); };
    // The words on the page with their boxes. Tests press what somebody would read there.
    function keep(memory, at, count, text, length) {
        const data = new DataView(memory, at, count * 112), words = new Uint8Array(memory, text, length);
        probe.labels = Array.from({length: count}, (_, n) => {
            const at = n * 112, start = data.getUint32(at + 84, true), box = [0, 4, 8, 12].map(byte => data.getFloat32(at + byte, true));
            return {words: new TextDecoder().decode(words.slice(start, start + data.getUint32(at + 88, true))), box,
                size: data.getFloat32(at + 80, true), face: data.getUint32(at + 96, true)};
        }).filter(({words}) => words);
    }
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, [module, {env}]) {
        const {engine_host_draw: draw, engine_host_write: write} = env;
        const instance = new Real(module, {env: {...env,
            engine_host_draw(...args) { probe.draws++; return draw(...args); },
            engine_host_write(...args) { keep(instance.exports.memory.buffer, ...args); return write(...args); },
        }});
        const exports = {...instance.exports};
        exports.quiz_start = (...args) => {
            probe.game = instance.exports;
            return probe.handle = instance.exports.quiz_start(...args);
        };
        return {exports};
    }});
}

export const screens = {
    desktop: {width: 1280, height: 720, density: 1},
    iphone: {width: 844, height: 390, density: 3, touch: true},
    android: {width: 915, height: 412, density: 2.625, touch: true},
    // An old iPhone with the bars of its browser open.
    low: {width: 667, height: 325, density: 2, touch: true},
    upright: {width: 390, height: 844, density: 3, touch: true},
    tablet: {width: 1180, height: 820, density: 2, touch: true},
};

export async function playing(address, screen, run, {pictures, slow = 1} = {}) {
    const {width, height, density, touch} = screens[screen];
    if (pictures) mkdirSync(pictures, {recursive: true});
    return withChrome(async chrome => {
        const {tab, evaluate, open} = chrome;
        await ignoreGamepads(tab);
        const resize = (width, height) => tab("Emulation.setDeviceMetricsOverride",
            {width, height, deviceScaleFactor: density, mobile: !!touch, screenWidth: width, screenHeight: height});
        await resize(width, height);
        if (touch) await tab("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 5});
        if (slow > 1) await tab("Emulation.setCPUThrottlingRate", {rate: slow});
        await tab("Emulation.setFocusEmulationEnabled", {enabled: true});
        await tab("Page.addScriptToEvaluateOnNewDocument", {source: "(" + watch + ")()"});
        // The game as it was last saved, and what the page around it shows.
        const see = () => evaluate(() => {
            const text = localStorage.getItem("lo-tengo.partida.v1");
            const {log, draws, devices, labels = [], sounds = 0} = window.probe ?? {log: [], draws: 0, devices: []};
            return {
                game: text ? JSON.parse(text) : undefined, log, draws, sounds, labels, devices: devices.length,
                isCovered: !document.querySelector("main").hidden, words: document.querySelector("main").innerText,
                isWriting: document.querySelector("#writing").open,
            };
        });
        async function until(what, test, seconds = 15) {
            for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(30)) {
                const seen = await see();
                if (test(seen)) return seen;
            }
            const {game, labels, ...rest} = await see();
            throw Error(what + " never happened: " + JSON.stringify({...rest, labels: labels.map(({words}) => words), phase: game?.phase, turn: game?.turn, cursor: game?.cursor}));
        }
        async function finger(type, ...points) {
            await tab("Input.dispatchTouchEvent", {type, touchPoints: points.map(([x, y, id = 0]) => ({x, y, id}))});
        }
        async function tap(x, y) {
            if (touch) {
                await finger("touchStart", [x, y]);
                await wait(35);
                await finger("touchEnd");
            } else for (const type of ["mousePressed", "mouseReleased"]) {
                await tab("Input.dispatchMouseEvent", {type, x, y, button: "left", clickCount: 1});
            }
            await wait(60);
        }
        // The page lies on its side when the phone stands up.
        const place = (x, y) => width < height && touch ? [width - y, x] : touch ? [x, y] : [x / density, y / density];
        const touching = (x, y) => tap(...place(x, y));
        const match = (label, words) => words instanceof RegExp ? words.test(label.words) : label.words === words;
        // Presses the middle of some words once they are there. A value has its arrows inside the same words on a big screen.
        async function choose(words, {nth = 0, part = 0.5} = {}) {
            const {labels} = await until("the words " + words, seen => seen.labels.filter(label => match(label, words)).length > nth);
            const [x, y, w, h] = labels.filter(label => match(label, words))[nth].box;
            await touching(x + w * part, y + h / 2);
        }
        const codes = {Enter: 13, Escape: 27, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8, Space: 32};
        async function press(code) {
            await tab("Input.dispatchKeyEvent", {type: code === "Enter" ? "keyDown" : "rawKeyDown", code, key: code, windowsVirtualKeyCode: codes[code], ...(code === "Enter" ? {text: "\r"} : {})});
            await wait(35);
            await tab("Input.dispatchKeyEvent", {type: "keyUp", code, key: code, windowsVirtualKeyCode: codes[code]});
            // The game takes a quicker second press for a switch that chatters.
            await wait(75);
        }
        const write = text => tab("Input.insertText", {text});
        // A button of an Xbox controller, or its stick.
        async function push(button, x = 0, y = 0) {
            const hold = held => evaluate((held, x, y) => {
                window.probe.pads = [{index: 0, connected: true, mapping: "standard", timestamp: performance.now(), axes: [x, y, 0, 0],
                    id: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)",
                    buttons: Array.from({length: 17}, (_, n) => ({pressed: n === held, touched: n === held, value: Number(n === held)}))}];
            }, held, held === undefined ? 0 : x, held === undefined ? 0 : y);
            await hold(button ?? -1);
            await wait(70);
            await hold();
            await wait(70);
        }
        async function look(name) {
            const {data} = await tab("Page.captureScreenshot", {format: "png"});
            if (pictures) writeFileSync(join(pictures, name + ".png"), Buffer.from(data, "base64"));
        }
        async function start(path = "") {
            await open(address + path);
            await until("the first picture", seen => !seen.isCovered, 30);
        }
        return run({...chrome, resize, see, until, finger, tap, touching, choose, press, write, push, look, start, width, height, touch});
    });
}
