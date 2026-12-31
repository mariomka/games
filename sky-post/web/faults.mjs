// Breaks each thing a map waits for on its way in and checks that the map arrives, or that the game
// says why not. Part of "just test-web". The builder is the real one. The workers, the network and
// the GPU are stand-ins that fail on demand. "just web-faults" does the same in the real page.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { layout } from "../../engine/web/tools/layout.mjs";

registerHooks({resolve(name, context, next) {
    if (name === "./layout.mjs") return {url: "data:text/javascript," + encodeURIComponent(layout), shortCircuit: true};
    const shared = new URL("../../engine/web/" + name, import.meta.url);
    return next(name.startsWith("./") && existsSync(shared) ? shared.href : name, context);
}});
const {build, chapters, painter, pictures} = await import("./assets.mjs");

const module = new WebAssembly.Module(readFileSync("build/game.wasm"));
const maps = new Map();
const built = map => {
    if (!maps.has(map)) maps.set(map, build({module, map}));
    return structuredClone(maps.get(map));
};
const FRAME = 1 / 60;
let fault, workers, fetched, open;

class Image {
    constructor(name) { this.name = name; open.add(this); }
    close() { open.delete(this); }
}
class FakeWorker {
    constructor() {
        if (fault.noWorkers) throw Error("no workers");
        workers.push(this);
        if (fault.workerFails) setImmediate(() => this.onerror?.({message: "script gone"}));
    }
    postMessage({id, build: order, paint, cancel}) {
        if (cancel || fault.workerFails) return;
        const answer = data => { if (!this.isGone) this.onmessage({data}); };
        const kind = order ? "build" : "paint";
        const {silent, fails, late = 0, twice} = fault[kind] ?? {};
        if (silent) return;
        const reply = () => {
            if (fails) return answer({id, error: kind + " broke"});
            answer({id, made: order ? built(order.map) : new Image(paint.name)});
            if (twice) answer({id, made: order ? built(order.map) : undefined});
        };
        if (late) held.push({at: late, reply});
        else setImmediate(reply);
    }
    terminate() { this.isGone = true; }
}
let held = [];
globalThis.Worker = FakeWorker;
globalThis.fetch = async (url, {signal}) => {
    fault.request?.(signal);
    fetched++;
    const name = String(url).split("/").at(-1);
    if (fault.offline || fetched <= (fault.dropped ?? 0)) throw TypeError("Failed to fetch");
    if (fault.gone?.(name)) return {ok: false, status: 404};
    if (fault.hangs) return new Promise(() => {});
    return {ok: true, blob: async () => name};
};
globalThis.createImageBitmap = async name => new Image(name);
console.warn = () => {};

const settle = () => new Promise(resolve => setImmediate(() => setImmediate(resolve)));

// A GPU that notes what it was given.
function graphics() {
    const lands = new Set();
    return {
        lands, released: 0, release() { this.released++; },
        landscape({vertex, index, kept}, layers) {
            if (fault.refuses?.()) throw Error("out of memory");
            const land = {
                writes: [vertex, index, kept].flatMap(({chunks}) => chunks.map(() => () => {})), placed: [],
                place(array, n, image) { assert.ok(open.has(image), "a closed picture"); land.placed.push(array + n); },
                finish() { land.isDone = true; assert.equal(land.placed.length >= layers[0] + layers[1], true); },
                destroy() { lands.delete(land); },
            };
            lands.add(land);
            return land;
        },
    };
}

function begin(next) {
    fault = next;
    workers = [];
    held = [];
    fetched = 0;
    open = new Set();
    const paint = painter(false), gpu = graphics();
    const adopted = [];
    const coming = chapters({module, phone: false, paint, gpu: () => gpu, progress() {}, adopt: words => adopted.push(words)});
    let clock = 0;
    async function frame() {
        clock += FRAME;
        for (const late of held.filter(({at}) => at <= clock)) { held.splice(held.indexOf(late), 1); late.reply(); }
        paint.tend(FRAME);
        coming.step(FRAME);
        await settle();
    }
    // Plays until the map is there. Returns the seconds it took.
    async function arrive(map, isNow, seconds = 60) {
        const from = clock, count = adopted.length;
        while (adopted.length === count) {
            if (clock - from > seconds) assert.fail("map " + map + " never came");
            coming.want(map, isNow);
            await frame();
        }
        assert.deepEqual(adopted.at(-1), built(map).words);
        const {land, plan} = coming.take();
        assert.ok(land.isDone && plan.map);
        return clock - from;
    }
    return {coming, paint, gpu, adopted, frame, arrive};
}

async function check(name, next, {isNow = false, most = 30} = {}) {
    const game = begin(next);
    const seconds = await game.arrive(1, isNow);
    assert.ok(seconds < most, name + " took " + seconds.toFixed(1) + " s");
    // What was wrong once must not spoil the next one.
    await game.arrive(2, isNow);
    for (let n = 0; n < 60; n++) { game.coming.want(-1, false); await game.frame(); }
    assert.equal(open.size, 0, name + " leaked pictures");
    assert.equal(game.gpu.lands.size, 2, name + " leaked landscapes");
    console.log(name.padEnd(48), seconds.toFixed(1), "s");
}

await check("nothing wrong", {});
await check("no workers at all", {noWorkers: true});
await check("worker script gone", {workerFails: true});
await check("builder never answers", {build: {silent: true}}, {isNow: true, most: 10});
await check("builder fails", {build: {fails: true}});
await check("builder answers after the page built it", {build: {late: 4.5}});
await check("builder answers twice", {build: {twice: true}});
await check("decoder never answers", {paint: {silent: true}}, {isNow: true, most: 10});
await check("decoder fails", {paint: {fails: true}});
await check("decoder answers late", {paint: {late: 6}});
await check("neither worker answers", {build: {silent: true}, paint: {silent: true}}, {isNow: true, most: 12});
await check("first downloads fail", {paint: {fails: true}, dropped: 6});
{
    let left = 2;
    await check("GPU refuses twice", {refuses: () => left-- > 0}, {isNow: true});
}

{
    // When workers are unavailable, dropping a preview must still free its connections.
    const requests = [];
    begin({noWorkers: true, hangs: true, request: signal => requests.push(signal)});
    const paint = painter(false);
    const card = paint.ask("abandoned", 512);
    paint.drop(card);
    assert.equal(requests.length, 1);
    assert.ok(requests[0].aborted, "still downloading an abandoned picture");
}
{
    // Late pictures of a map nobody wants any more must not hold up the wanted one.
    const game = begin({paint: {late: 0.5}});
    for (const map of [3, 4, 5, 6, 3, 5]) for (let n = 0; n < 25; n++) { game.coming.want(map, true); await game.frame(); }
    await game.arrive(1, true);
    assert.equal(game.gpu.lands.size, 1);
    game.coming.want(-1, false);
    for (let n = 0; n < 60; n++) await game.frame();
    assert.equal(open.size, 0, "pictures of abandoned maps leaked");
    console.log("Changed their mind six times, the last map came");
}
{
    // Wanted again after it was given up.
    const game = begin({paint: {late: 0.2}});
    for (let n = 0; n < 40; n++) { game.coming.want(n % 2 ? 1 : -1, false); await game.frame(); }
    await game.arrive(1, false);
}
{
    // The GPU went away with two maps in memory: from then on only one at a time.
    const game = begin({});
    for (let n = 0; n < 5; n++) { game.coming.want(1, false); await game.frame(); }
    game.coming.restart();
    assert.equal(game.gpu.lands.size, 0);
    for (let n = 0; n < 30; n++) { game.coming.want(1, false); await game.frame(); }
    assert.equal(game.adopted.length, 0, "it tried two maps again");
    await game.arrive(1, true);
    assert.equal(game.gpu.released, 1, "the old map has to go first");
}
{
    // A fault that does not pass ends in an error, and only once the game needs the map.
    const game = begin({paint: {fails: true}, offline: true});
    for (let n = 0; n < 60 * 40; n++) { game.coming.want(1, false); await game.frame(); }
    await assert.rejects(game.arrive(1, true, 40), /did not arrive.*Failed to fetch/);
    const broken = begin({refuses: () => true});
    for (let n = 0; n < 300; n++) { broken.coming.want(1, false); await broken.frame(); }
    await assert.rejects(broken.arrive(1, true, 40), /out of memory/);
    console.log("Without any way out, it says so");
}
{
    // The Maps page starts on paper. Fetch only this season's prints, then
    // drop them when the same painting is needed at story size.
    const files = new Set();
    const page = pictures({
        ask(name) { files.add(name); return {name, waited: 0}; },
        drop(card) { files.delete(card.name); },
    });
    const plan = built(0).plan;
    page.begin(plan);
    const ids = new Map([...plan.pages].map(([id, name]) => [name, id]));
    const story = ids.get("story-sack");
    const scene = new Set([story]);
    page.expect([], true);
    assert.equal(files.size, 0);
    assert.ok(page.prepare([story, ids.get("letter-mount"), ids.get("letter-winter-3"), ids.get("mark-islands"),
        ids.get("icon-letters"), ids.get("icon-back")]));
    assert.deepEqual([...files], ["maps/icon-letters", "icon-back", "maps/story-sack", "maps/letter-mount",
        "maps/letter-winter-3", "maps/mark-islands"]);
    assert.equal(page.missing, 6);
    assert.equal(page.get(story), undefined);
    page.expect(scene, true);
    assert.ok(files.has("story-sack") && files.has("maps/story-sack"));
    assert.ok(page.prepare([ids.get("postcard-desert"), ids.get("story-forest")]));
    assert.deepEqual(files, new Set(["story-sack", "maps/postcard-desert", "maps/story-forest"]));
    page.expect(scene);
    assert.equal(page.prepare(scene), false);
    assert.deepEqual(files, new Set(["story-sack"]));
    page.close();
    assert.equal(files.size, 0);
}
{
    // A page goes on the screen without a picture that never comes, and gets it if it does.
    const paint = (begin({hangs: true, paint: {late: 5}}), painter(false));
    const spares = new Map(["letter", "album-page", "device-keys-left", "device-keys-right-en", "device-pad"].map(name => [name, {}]));
    const page = pictures(paint, name => spares.get(name));
    const {plan} = built(1);
    page.begin(plan);
    const id = name => [...plan.pages].find(([, file]) => file === name)[0];
    const photo = id("letter-1");
    const visible = new Set([photo, ...[...spares.keys()].map(id)]);
    let seconds = 0;
    while (!page.prepare(visible)) { seconds += FRAME; paint.tend(FRAME); assert.ok(seconds < 3, "the page never came"); }
    for (const [name, spare] of spares) assert.equal(page.get(id(name)), spare, name + " must still be legible offline");
    assert.equal(page.get(photo), undefined);
    assert.equal(page.missing, visible.size);
    for (const {reply} of held.splice(0)) reply();
    await settle();
    assert.equal(page.missing, 0);
    for (const [name, spare] of spares) assert.ok(page.get(id(name)) && page.get(id(name)) !== spare);
    page.close();
    paint.close();
    assert.equal(open.size, 0);
}
console.log("Every fault ends in the next map or in a message");
process.exit(0);
