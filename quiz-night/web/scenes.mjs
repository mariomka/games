// Measures the frames of the real page with eight players at the table. Serve the build first and leave the machine alone.
// node quiz-night/web/scenes.mjs [--phone] [--port 18992]
import { parseArgs } from "node:util";
import { withChrome } from "../../engine/web/tools/chrome.mjs";
import { emulate, injected, line, summarise, watch } from "../../engine/web/tools/probe.mjs";

const {values: {phone, port}} = parseArgs({options: {phone: {type: "boolean", default: false}, port: {type: "string", default: "18992"}}});
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const card = {prompt: "¿En qué país está la ciudad inca de Machu Picchu?", answers: ["Perú", "Bolivia", "Ecuador", "Colombia"], right: 0};
const turn = changes => JSON.stringify({
    phase: "Pass", count: 8, seated: true, goal: 6, turn: 0, cursor: 0, die: 6, step: 0, category: 0, card, is_final: false, awarded: false, seed: 7,
    players: [0, 1, 2, 3, 4, 5, 6, 7].map(piece => ({name: "Persona " + piece, piece, child: false, deck_chosen: true, space: piece * 3, earned: 31})),
    piles: Array.from({length: 12}, () => ({used: [], carried: 0})), ...changes,
});

// The exports that `watch` leaves out.
function reach() {
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {construct(Real, args) {
        const made = new Real(...args), {quiz_start: start} = made.exports;
        return {exports: {...made.exports, quiz_start: (...values) => { window.quiz = made.exports; return window.quizHandle = start(...values); }}};
    }});
}
const show = text => {
    const bytes = new TextEncoder().encode(text), {quiz} = window, at = quiz.blood_alloc(bytes.length, 16);
    new Uint8Array(quiz.memory.buffer, at, bytes.length).set(bytes);
    quiz.quiz_show(window.quizHandle, at, bytes.length);
    quiz.blood_free(at, bytes.length);
};

await withChrome(async ({tab, evaluate, open}) => {
    await emulate(tab, phone);
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: injected(watch, false, "quiz") + injected(reach)});
    await open("http://localhost:" + port + "/");
    for (let n = 0; n < 200 && !await evaluate(() => document.querySelector("main").hidden); n++) await wait(50);
    const opened = await evaluate(() => {
        const files = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")];
        return {picture: performance.getEntriesByName("game-picture")[0]?.startTime, files: files.length, bytes: files.reduce((sum, file) => sum + file.transferSize, 0)};
    });
    console.log("first picture after", Math.round(opened.picture), "ms,", opened.files, "files,", (opened.bytes / 1e6).toFixed(2), "MB on the wire");
    await wait(1000);
    const look = () => evaluate(() => ({from: performance.now(), bytes: window.probe.bytes, peak: window.probe.peak, wasm: window.probe.wasm()}));
    const spans = [];
    for (const [name, text, seconds] of [["start", null, 3], ["pass", turn(), 4], ["board", turn({phase: "Move"}), 5], ["walk and question", turn({phase: "Walk"}), 5],
        ["reveal", turn({phase: "Reveal"}), 4], ["winner", turn({phase: "Winner"}), 6]]) {
        if (text) await evaluate(show, text);
        await wait(150);
        const {from} = await look();
        await wait(seconds * 1000);
        const {from: to, ...sizes} = await look();
        spans.push({name, from, to, ...sizes});
    }
    const seen = await evaluate(() => { const {draws, ticks, done, gaps, errors, warnings} = window.probe; return {draws, ticks, done, gaps, footprints: [], errors, warnings}; });
    for (const span of spans) {
        summarise(span, seen);
        console.log(line(span), "|", (span.frames / (span.to - span.from) * 1000).toFixed(1), "frames a second");
    }
    if (seen.errors.length + seen.warnings.length) throw Error([...seen.errors, ...seen.warnings].join("\n"));
});
