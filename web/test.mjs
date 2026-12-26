// Exercise the compiled program, including the ABI, in V8 without a display or audio device.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const module = new WebAssembly.Module(readFileSync("build/web/game.wasm"));
const decoder = new TextDecoder();
for (const mode of [0, 1, 2, 3]) {
    let game, meshes = 0, batches = 0, frames = 0, keys = 0n, page = "", saved = "", peak = 0;
    const shots = new Set();
    const images = [];
    const read = (at, length) => decoder.decode(new Uint8Array(game.memory.buffer, at, length));
    const env = {
        engine_host_load_image(at, count) {
            return images.push(read(at, count));
        },
        engine_host_upload() { return ++meshes; },
        engine_host_keep() { return ++batches; },
        engine_host_poll(at) {
            const view = new DataView(game.memory.buffer, at);
            view.setBigUint64(0, keys, true);
            view.setUint32(116, 1920, true);
            view.setUint32(120, 1080, true);
        },
        engine_host_draw(frame, instances, count, draws, length) {
            assert.ok(count && length);
            frames++;
            return 1;
        },
        engine_host_write(labels, count, at, length) { page = read(at, length); },
        engine_host_show_pointer() {},
        engine_host_toggle_fullscreen() {},
        engine_host_audio_room() { return frames < 60 ? 735n : -1n; },
        engine_host_write_audio(at, length) {
            const samples = new Float32Array(game.memory.buffer, at, length);
            for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        },
        engine_host_error() { assert.fail("host error"); },
        sky_error(at, count) { assert.fail(read(at, count)); },
        sky_save(at, count) {
            assert.equal(mode, 0, "a demo tried to save");
            saved = read(at, count);
        },
        sky_shot(at, count) { shots.add(read(at, count)); },
    };
    game = new WebAssembly.Instance(module, {env}).exports;
    game.__wasm_call_ctors?.();
    const handle = game.sky_start(mode, 0, 0, 0, 0);
    const step = () => game.sky_tick(handle, 1 / 60);
    assert.ok(handle);
    if (mode === 0) {
        const press = key => {
            keys = 1n << BigInt(key);
            step();
            keys = 0n;
            step();
        };
        step();
        assert.match(page, /Partida nueva/);
        assert.doesNotMatch(page, /Mapas|Salir/);
        press(1); // S
        press(1);
        press(49); // Space
        assert.match(page, /Música/);
        press(0); // A turns music down.
        assert.match(saved, /^correo-del-cielo 1\n/);
        press(53);
        press(13); // W
        press(13);
        press(49);
        assert.match(page, /¿Quién juega\?/);
        press(49);
        press(36); // Return joins on the other keyboard half.
        assert.match(page, /Todo listo/);
        press(36);
        for (let n = 0; n < 3600 && step() !== 1; n++) {}
        assert.equal(step(), 1);
        press(53);
        assert.match(page, /Pausa/);
    } else {
        const limit = 30000;
        while (frames < limit) {
            const delivered = step() === 2;
            if (delivered && (mode !== 1 || shots.size === 14)) break;
        }
        assert.ok(frames < limit, "delivery or final picture missing");
    }
    assert.ok(peak > 0 && peak <= 1, "bad audio");
    game.sky_close(handle);
    console.log({mode, frames, meshes, batches, shots: shots.size, peak});
}
