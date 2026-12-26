import { catalogue } from "./pictures.mjs";

// Runs the landscape builder of the same Wasm in an instance of its own. The result has everything
// the renderer needs, and as words what Blood needs to draw from it. No game exists in here.
export function buildChapter(module, map, packer) {
    let exports, plan, words;
    const memory = () => exports.memory.buffer;
    const read = (at, length) => new TextDecoder().decode(new Uint8Array(memory(), at, length));
    const {upload, keep, finish} = packer(memory);
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) =>
        [name, () => { throw Error("A landscape cannot call " + name); }]));
    Object.assign(env, {
        sky_chapter: (at, length) => { plan = catalogue(read(at, length)); },
        sky_error: (at, length) => { throw Error(read(at, length)); },
        sky_built: (at, count) => { words = new Uint32Array(memory(), at, count).slice(); },
        engine_host_load_image: (at, length, scene) => plan.register(read(at, length), scene),
        engine_host_upload: upload, engine_host_keep: keep, engine_host_error: () => 0n,
    });
    exports = new WebAssembly.Instance(module, {env}).exports;
    exports.__wasm_call_ctors?.();
    exports.sky_build(map);
    const {large, small, pages, panorama} = plan;
    return {geometry: finish(), plan: {map: plan.map, large, small, pages, panorama}, words};
}
