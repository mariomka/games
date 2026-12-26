import { isWorld } from "./pictures.mjs";

export async function fetchFile(name) {
    const response = await fetch(new URL(name, import.meta.url));
    if (!response.ok) throw Error(name + " (" + response.status + ")");
    return response;
}

export async function painting(name, size, phone) {
    const small = phone && isWorld(name);
    const file = await fetchFile((small ? "art/phone/" : "art/") + name + ".webp");
    const options = {premultiplyAlpha: "premultiply"};
    if (size && !small) Object.assign(options, {resizeWidth: size, resizeHeight: size, resizeQuality: "high"});
    return createImageBitmap(await file.blob(), options);
}

// One worker decodes every painting. Each landscape gets a worker of its own, which ends with it and
// so gives back the memory the building took.
export function workshop(phone) {
    function hire() {
        const worker = new Worker(new URL("./workshop.mjs", import.meta.url), {type: "module"});
        const jobs = new Map();
        let serial = 0;
        worker.onmessage = ({data: {id, made, error}}) => {
            const {resolve, reject} = jobs.get(id);
            jobs.delete(id);
            if (error) reject(Error(error));
            else resolve(made);
        };
        worker.onerror = event => {
            for (const {reject} of jobs.values()) reject(Error(event.message ?? "No se pudo cargar una parte del juego."));
            jobs.clear();
        };
        const ask = job => new Promise((resolve, reject) => {
            const id = ++serial;
            jobs.set(id, {resolve, reject});
            worker.postMessage({id, ...job});
        });
        return {ask, dismiss: () => worker.terminate()};
    }
    const painter = hire();
    const paint = (name, size) => painter.ask({paint: {name, size, phone}});
    // Without an answer when `signal` aborts: whoever asked has gone.
    function build(module, map, signal) {
        const builder = hire();
        signal.addEventListener("abort", builder.dismiss, {once: true});
        return builder.ask({build: {module, map, phone}}).finally(builder.dismiss);
    }
    return {paint, build, close: painter.dismiss};
}

// The pictures on the page, by what they are, so they outlive a change of map. Whatever is neither
// on the page nor expected on the next one is closed.
export function pictures(paint, failed) {
    const cards = new Map();
    let plan, visible = new Set(), expected = new Set();
    // A stamp of this map is also a layer of its landscape, at the size it has there.
    function key(id) {
        const page = plan.pages.get(id);
        return page ? page + " 0" : [...plan.large, ...plan.small][id - 1] + " 512";
    }
    const isWanted = name => visible.has(name) || expected.has(name);
    function request() {
        for (const [name, card] of cards) {
            if (isWanted(name) || !card.image) continue;
            card.image.close();
            cards.delete(name);
        }
        for (const name of [...visible, ...expected]) {
            if (cards.has(name)) continue;
            const card = {};
            cards.set(name, card);
            const [file, size] = name.split(" ");
            card.arrival = paint(file, Number(size)).then(image => {
                card.image = image;
                if (!isWanted(name)) request();
            }).catch(failed);
        }
    }
    function prepare(ids) {
        visible = new Set([...ids].map(key));
        request();
        return [...visible].every(name => cards.get(name).image);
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
        idle: () => Promise.all([...visible].map(name => cards.get(name).arrival)),
    };
}

// The landscape on its way. Building and decoding happen in the workshop. What only this thread can
// do, handing it to the GPU, goes in small pieces: one a frame, or a few milliseconds of them when
// the game already waits for it.
const HASTE = 5;
// How many paintings are decoded ahead, which is also how many wait in memory.
const AHEAD = 2, HURRIED_AHEAD = 8;

export function chapters({module, workshop, gpu, adopt, progress, failed}) {
    let coming, isUrgent = false, isHurried = false, deadline = 0, proceed;

    function turn() {
        if (isHurried || performance.now() < deadline) return;
        return new Promise(resolve => { proceed = resolve; });
    }
    function step() {
        deadline = isUrgent ? performance.now() + HASTE : 0;
        const next = proceed;
        proceed = undefined;
        next?.();
    }

    async function bring(job) {
        const {signal} = job.leaving;
        const {geometry, plan, words} = await workshop.build(module, job.map, signal);
        await turn();
        if (signal.aborted) return;
        const {large, small, panorama} = plan;
        const land = gpu().landscape(geometry, [large.length, small.length]);
        signal.addEventListener("abort", land.destroy, {once: true});
        const paintings = [
            ...large.map((name, n) => ["large", n, name, 1024]), ...small.map((name, n) => ["small", n, name, 512]),
            ...(panorama ? [["panorama", 0, panorama, 0]] : []),
        ];
        const total = land.writes.length + paintings.length;
        let done = 0;
        while (land.writes.length) {
            await turn();
            if (signal.aborted) return;
            land.writes.shift()();
            progress(++done / total);
        }
        const decoded = [];
        for (let n = 0; n < paintings.length; n++) {
            const last = Math.min(paintings.length, n + (isHurried || isUrgent ? HURRIED_AHEAD : AHEAD));
            for (let i = n + decoded.length; i < last; i++) decoded.push(workshop.paint(paintings[i][2], paintings[i][3]));
            const image = await decoded.shift();
            await turn();
            if (signal.aborted) {
                image.close();
                for (const rest of decoded) rest.then(image => image.close());
                return;
            }
            land.place(paintings[n][0], paintings[n][1], image);
            image.close();
            progress(++done / total);
        }
        land.finish();
        Object.assign(job, {land, plan});
        adopt(words);
    }

    // The game says which map it needs, and whether it already waits for it.
    function want(map, isNow) {
        isUrgent = isNow;
        if (coming?.map === map) return;
        cancel();
        if (map < 0) return;
        const job = {map, leaving: new AbortController()};
        coming = job;
        job.arrival = bring(job).catch(error => { if (!job.leaving.signal.aborted) failed(error); });
    }
    function cancel() {
        coming?.leaving.abort();
        coming = undefined;
        proceed = undefined;
    }
    function take() {
        const {land, plan} = coming;
        coming = undefined;
        isUrgent = false;
        return {land, plan};
    }
    // Without a picture to keep smooth, such as before the title.
    async function hurry() {
        isHurried = true;
        const next = proceed;
        proceed = undefined;
        next?.();
        await coming?.arrival;
        isHurried = false;
    }
    return {want, take, step, hurry, cancel, get isUrgent() { return isUrgent; }};
}
