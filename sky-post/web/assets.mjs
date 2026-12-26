import { catalogue, isWorld, panoramaId } from "./pictures.mjs";

export async function fetchFile(name) {
    const response = await fetch(new URL(name, import.meta.url));
    if (!response.ok) throw Error(name + " (" + response.status + ")");
    return response;
}

async function painting(name, size, phone) {
    const small = phone && isWorld(name);
    const file = await fetchFile((small ? "art/phone/" : "art/") + name + ".webp");
    const options = {premultiplyAlpha: "premultiply"};
    if (size && !small) Object.assign(options, {resizeWidth: size, resizeHeight: size, resizeQuality: "high"});
    return createImageBitmap(await file.blob(), options);
}

// Blood registers its whole catalogue synchronously. Only the current landscape and the actual
// labels on the page request pixels. A stamp can be both a scene layer and a page illustration.
export function pictures(progress, phone) {
    const cards = new Map(), missing = new Set();
    let chapter, building = false;
    function close() {
        for (const card of cards.values()) card.close();
        cards.clear();
        missing.clear();
    }
    function begin(name) {
        close();
        chapter = catalogue(name);
        building = true;
    }
    function prepare(visible) {
        for (const [id, card] of cards) {
            if (id < 512 || visible.has(id)) continue;
            card.close();
            cards.delete(id);
        }
        missing.clear();
        for (const id of visible) {
            if (!cards.has(id) && !(building && id < 512)) missing.add(id);
        }
        return !building && !missing.size;
    }
    async function load(gpu) {
        const {large, small, pages, panorama} = chapter;
        let done = 0;
        const sceneCount = large.length + small.length + (panorama ? 1 : 0);
        const total = missing.size + (building ? sceneCount : 0);
        async function read(name, size, id) {
            const image = await painting(name, size, phone);
            if (id >= 512 || name.startsWith("stamp-")) cards.set(id, image);
            progress(++done / total);
            return image;
        }
        const needed = [...missing].map(id => read(pages.get(id), 0, id));
        if (building) {
            const [big, little, wide] = await Promise.all([
                Promise.all(large.map((name, i) => read(name, 1024, i + 1))),
                Promise.all(small.map((name, i) => read(name, 512, large.length + i + 1))),
                panorama ? read(panorama, 0, panoramaId) : null,
                ...needed,
            ]);
            gpu.ready({large: big, small: little, panorama: wide});
            wide?.close();
            for (const [i, image] of [...big, ...little].entries()) if (!cards.has(i + 1)) image.close();
            building = false;
        } else {
            await Promise.all(needed);
        }
        missing.clear();
    }
    return {
        begin, prepare, load, close, get: id => cards.get(id),
        register: (path, scene) => chapter.register(path, scene),
        get pending() { return building || missing.size > 0; },
    };
}
