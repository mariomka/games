// Brings the sounds and the tune of a level into the game while it runs, a little in each frame.
import { order } from "./maker.mjs";

// Samples in one go, and for how many milliseconds of a frame.
const PIECE = 1 << 17, HASTE = 2;

export function recordings({module, wasm, game}) {
    const at = wasm.blood_alloc(PIECE * 4, 16);
    let sounds = begin({module, what: "sounds"}, -1), song, wanted = -1;

    function begin(what, tune) {
        return {tune, order: order(what), n: 0, done: 0};
    }
    // Hands over one piece. The game may have to wait until the last tune has faded away.
    function pass(job, made) {
        const samples = made[job.n];
        const piece = samples.subarray(job.done, job.done + PIECE);
        new Float32Array(wasm.memory.buffer, at, piece.length).set(piece);
        if (!wasm.toys_bring(game, job.tune, job.n, job.done, samples.length, at, piece.length)) return false;
        job.done += piece.length;
        if (job.done < samples.length) return true;
        made[job.n++] = undefined;
        job.done = 0;
        return true;
    }
    function tend(seconds) {
        const end = performance.now() + HASTE;
        for (const job of [sounds, song]) {
            const made = job?.order.look(seconds);
            if (!made) continue;
            while (job.n < made.length && pass(job, made)) if (performance.now() > end) return;
            if (job.n < made.length) continue;
            if (job === sounds) sounds = undefined;
            else song = undefined;
        }
    }
    // The game says in every frame which tune it misses.
    function want(tune) {
        if (tune === wanted) return;
        wanted = tune;
        song?.order.dismiss();
        song = tune < 0 ? undefined : begin({module, what: "song", tune}, tune);
    }
    function close() {
        sounds?.order.dismiss();
        song?.order.dismiss();
    }
    return {tend, want, close, get isComing() { return !!(sounds || song); }};
}
