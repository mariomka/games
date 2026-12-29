// Everything that takes long, made in an instance of the same Wasm that has no game: the models, the sounds and the tunes.
import { hire } from "./worker.mjs";
import * as structs from "./layout.mjs";
import { packer } from "./packed.mjs";

// How finely a phone divides the floor, whatever comes by the dozen, and all that is small in the picture.
const PHONE_DETAIL = 0.45;

// `order` has the module and what to make: "meshes", "sounds" or "song", the last with a `tune`.
export function make({module, what, tune, phone}) {
    let exports;
    const memory = () => exports.memory.buffer;
    const recordings = [];
    let reach;
    const {upload, finish} = packer(memory, phone, structs);
    const env = Object.fromEntries(WebAssembly.Module.imports(module).map(({name}) =>
        [name, () => { throw Error("Nobody plays here, but it called " + name); }]));
    Object.assign(env, {
        toys_heard: (n, at, length) => { recordings[n] = new Float32Array(memory(), at, length).slice(); },
        toys_reached: (at, count) => { reach = new Float32Array(memory(), at, count).slice(); },
        toys_error: (at, length) => { throw Error(new TextDecoder().decode(new Uint8Array(memory(), at, length))); },
        engine_host_upload: upload, engine_host_error: () => 0n,
    });
    exports = new WebAssembly.Instance(module, {env}).exports;
    exports.__wasm_call_ctors?.();
    if (what === "meshes") {
        exports.toys_meshes(phone ? PHONE_DETAIL : 1);
        return {...finish(), reach};
    }
    if (what === "sounds") exports.toys_sounds();
    else exports.toys_song(tune);
    return recordings;
}

// How long somebody waits for a worker, in seconds of running game, before the page does it by itself.
const PATIENCE = 6;

// Something on its way. Whoever wants it looks at it in every frame, so no signal can get lost.
export function order(what) {
    let made, failure, worker, age = 0;
    try {
        worker = hire(new URL("./workshop.mjs", import.meta.url));
        worker.ask(what).then(result => { made ??= result; }, error => { failure = error; }).finally(dismiss);
    } catch (error) {
        failure = error;
    }
    // Its memory goes with it.
    function dismiss() {
        worker?.dismiss();
        worker = undefined;
    }
    function look(seconds) {
        age += seconds;
        const isLate = !made && (failure || age > PATIENCE);
        if (isLate) {
            console.warn("The page makes " + what.what + " by itself.", failure?.message ?? "No answer");
            dismiss();
            made = make(what);
        }
        return made;
    }
    return {look, dismiss};
}
