import { buildChapter } from "./chapter.mjs";
import * as structs from "./layout.mjs";
import { packer } from "./packed.mjs";
import { isWorld } from "./pictures.mjs";

// Nothing in here waits without an end. Frames look at how far each thing has got and push it on, so
// no wake-up can be lost. Ages count seconds of running game: a hidden tab does not grow old.

// How long a worker may take before the page does the work itself. It costs a long frame.
const PATIENCE = 4;
// How long the game may stand still for a map, with nothing new arriving, before it says so.
const LAST = 20;
const RETRY = 1;
// A page of text goes on the screen without a picture that takes longer than this.
const LATE = 2;
const FETCH_MS = 30000;

export async function fetchFile(name, options) {
    const response = await fetch(new URL(name, import.meta.url), options);
    if (!response.ok) throw Error(name + " (" + response.status + ")");
    return response;
}

export async function painting({name, size, phone, isAgain}, lifetime) {
    const small = phone && isWorld(name);
    const signal = AbortSignal.any([lifetime, AbortSignal.timeout(FETCH_MS)]);
    // A second try takes any copy the browser kept, even one the server dropped with a new release.
    const file = await fetchFile((small ? "art/phone/" : "art/") + name + ".webp",
        {signal, cache: isAgain ? "force-cache" : "default"});
    const options = {premultiplyAlpha: "premultiply"};
    if (size && !small) Object.assign(options, {resizeWidth: size, resizeHeight: size, resizeQuality: "high"});
    return createImageBitmap(await file.blob(), options);
}

export const build = ({module, map, phone}) => buildChapter(module, map, memory => packer(memory, phone, structs));

function hire() {
    const worker = new Worker(new URL("./workshop.mjs", import.meta.url), {type: "module"});
    const jobs = new Map();
    let serial = 0, broken;
    worker.onmessage = ({data: {id, made, error}}) => {
        const job = jobs.get(id);
        if (!job) return made?.close?.();
        jobs.delete(id);
        if (error) job.reject(Error(error));
        else job.resolve(made);
    };
    worker.onerror = worker.onmessageerror = event => {
        broken = Error(event.message ?? "Worker failed to load");
        for (const {reject} of jobs.values()) reject(broken);
        jobs.clear();
    };
    const ask = (job, signal) => new Promise((resolve, reject) => {
        if (broken) throw broken;
        const id = ++serial;
        jobs.set(id, {resolve, reject});
        signal?.addEventListener("abort", () => {
            if (!jobs.delete(id)) return;
            reject(signal.reason);
            worker.postMessage({id, cancel: true});
        }, {once: true});
        worker.postMessage({id, ...job});
    });
    return {ask, dismiss: () => worker.terminate()};
}

// Decodes paintings in one worker, or here while that worker does not answer. The first answer
// counts. Whoever asks holds a card and looks at `image`.
export function painter(phone) {
    const open = new Set();
    let worker, isTrusted = true;
    try { worker = hire(); } catch { isTrusted = false; }

    function attempt(card, byWorker) {
        const job = {name: card.name, size: card.size, phone, isAgain: card.tries > 0};
        card.tries++;
        card.age = 0;
        card.running++;
        card.byWorker = byWorker;
        const {signal} = card.controller;
        (byWorker ? worker.ask({paint: job}, signal) : painting(job, signal)).then(image => {
            card.running--;
            if (byWorker) isTrusted = true;
            if (card.image || !open.has(card)) return image.close();
            card.image = image;
            open.delete(card);
            if (card.running) card.controller.abort();
        }, error => {
            card.running--;
            if (signal.aborted) return;
            card.error = error;
            if (byWorker) isTrusted = false;
        });
    }
    function ask(name, size) {
        const card = {name, size, controller: new AbortController(), image: undefined, error: undefined,
            tries: 0, age: 0, waited: 0, running: 0, byWorker: false};
        open.add(card);
        attempt(card, isTrusted);
        return card;
    }
    function drop(card) {
        open.delete(card);
        // A discarded preview can otherwise hold every connection the next map needs.
        card.controller.abort();
        card.image?.close();
        card.image = undefined;
    }
    function tend(seconds) {
        for (const card of open) {
            card.age += seconds;
            card.waited += seconds;
            const isOverdue = card.age > PATIENCE;
            const hasFailed = card.running === 0 && (card.byWorker || card.age > RETRY);
            if (isOverdue && card.byWorker) isTrusted = false;
            if (isOverdue || hasFailed) attempt(card, false);
        }
    }
    function close() {
        for (const card of open) drop(card);
        worker?.dismiss();
    }
    return {ask, drop, tend, close};
}

// The pictures on the page, by what they are, so they outlive a change of map. Whatever is neither
// on the page nor expected on the next one is closed.
export function pictures(paint) {
    const cards = new Map();
    let plan, visible = new Set(), expected = new Set();
    // A stamp of this map is also a layer of its landscape, at the size it has there.
    function key(id) {
        const page = plan.pages.get(id);
        return page ? page + " 0" : [...plan.large, ...plan.small][id - 1] + " 512";
    }
    function request() {
        for (const [name, card] of cards) {
            if (visible.has(name) || expected.has(name)) continue;
            paint.drop(card);
            cards.delete(name);
        }
        for (const name of [...visible, ...expected]) {
            if (cards.has(name)) continue;
            const [file, size] = name.split(" ");
            cards.set(name, paint.ask(file, Number(size)));
        }
    }
    const missing = () => [...visible].filter(name => !cards.get(name).image);
    function prepare(ids) {
        visible = new Set([...ids].map(key));
        request();
        return missing().every(name => cards.get(name).waited > LATE);
    }
    function expect(ids) {
        expected = new Set([...ids].map(key));
        request();
    }
    function close() {
        visible = new Set();
        expected = new Set();
        request();
    }
    return {
        prepare, expect, close, begin: next => { plan = next; }, get: id => cards.get(key(id)).image,
        get missing() { return missing().length; },
    };
}

// The landscape on its way. Building and decoding happen in workers. What only this thread can do,
// handing it to the GPU, goes in small pieces: one a frame, or a few milliseconds of them when the
// game already waits for it.
const HASTE = 5;
// How many paintings are decoded ahead, which is also how many wait in memory.
const AHEAD = 2, HURRIED_AHEAD = 8;

export function chapters({module, phone, paint, gpu, adopt, progress}) {
    let job, isUrgent = false, isTight = false, failures = 0, parked;

    function begin(map) {
        const next = {map, age: 0, still: 0, made: undefined, error: undefined, builder: undefined, land: undefined, plan: undefined,
            paintings: undefined, cards: [], placed: 0, done: 0, isReady: false};
        try {
            next.builder = hire();
            next.builder.ask({build: {module, map, phone}}).then(made => { next.made ??= made; }, error => { next.error ??= error; });
        } catch (error) {
            next.error = error;
        }
        return next;
    }
    function drop() {
        if (!job) return;
        job.builder?.dismiss();
        for (const card of job.cards) paint.drop(card);
        job.land?.destroy();
        job = undefined;
    }

    // Whether there was anything to do.
    function advance() {
        if (!job.made) {
            if (!job.error && job.age <= PATIENCE) return false;
            if (job.error) console.warn("A map is built in the page.", job.error.message);
            job.made = build({module, map: job.map, phone});
        }
        if (!job.land) {
            job.builder?.dismiss();
            const {geometry, plan} = job.made;
            const {large, small, panorama} = plan;
            if (isTight) gpu().release();
            job.plan = plan;
            job.land = gpu().landscape(geometry, [large.length, small.length]);
            job.paintings = [
                ...large.map((name, n) => ["large", n, name, 1024]), ...small.map((name, n) => ["small", n, name, 512]),
                ...(panorama ? [["panorama", 0, panorama, 0]] : []),
            ];
            job.total = job.land.writes.length + job.paintings.length;
            return true;
        }
        if (job.land.writes.length) {
            job.land.writes.shift()();
            return true;
        }
        if (job.placed < job.paintings.length) {
            const last = Math.min(job.paintings.length, job.placed + (isUrgent ? HURRIED_AHEAD : AHEAD));
            for (let n = job.placed + job.cards.length; n < last; n++) job.cards.push(paint.ask(job.paintings[n][2], job.paintings[n][3]));
            const card = job.cards[0];
            if (!card.image) return false;
            job.cards.shift();
            const [array, n] = job.paintings[job.placed++];
            job.land.place(array, n, card.image);
            paint.drop(card);
            return true;
        }
        job.land.finish();
        job.isReady = true;
        adopt(job.made.words);
        return true;
    }

    function step(seconds, haste = isUrgent ? HASTE : 0) {
        if (!job || job.isReady) return;
        job.age += seconds;
        const end = performance.now() + haste;
        let hasMoved = false;
        try {
            while (!job.isReady && advance()) {
                hasMoved = true;
                progress(++job.done / (job.total + 2));
                if (performance.now() >= end) break;
            }
        } catch (error) {
            return stumble(error);
        }
        job.still = hasMoved || !isUrgent ? 0 : job.still + seconds;
        if (job.still > LAST) throw Error("Map " + job.map + " did not arrive. " + (job.cards[0]?.error?.message ?? "No answer"));
    }

    // Nobody needs this map yet, so the game they are in goes on. It gets another chance on arrival.
    function stumble(error) {
        const {map} = job;
        console.warn("A map failed.", error);
        drop();
        if (isUrgent && ++failures > 2) throw error;
        if (isUrgent) job = begin(map);
        else parked = map;
    }

    // The game says in every frame which map it needs, and whether it already waits for it.
    function want(map, isNow) {
        const isAllowed = map >= 0 && (isNow || !isTight && map !== parked);
        if (isNow || map !== parked) parked = undefined;
        isUrgent = isNow;
        if (isAllowed && job?.map === map) return;
        drop();
        if (isAllowed) job = begin(map);
    }
    function take() {
        const {land, plan} = job;
        job = undefined;
        isUrgent = false;
        failures = 0;
        return {land, plan};
    }
    // The GPU was lost. If a second map was on its way there may be no room for two.
    function restart() {
        if (job && !isUrgent) isTight = true;
        drop();
    }
    return {want, take, step, drop, restart, get isUrgent() { return isUrgent; }, get isComing() { return job !== undefined && !job.isReady; }};
}
