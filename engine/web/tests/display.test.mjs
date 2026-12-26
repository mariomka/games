import assert from "node:assert/strict";
import { CHUNK, packer } from "../packed.mjs";
import { structs } from "../tools/layout.mjs";
import { drawingSize, isPhone } from "../display.mjs";

assert.ok(isPhone(5, 852, 393));
assert.ok(isPhone(5, 412, 915));
assert.ok(!isPhone(0, 852, 393));
assert.ok(!isPhone(10, 1920, 1080));
assert.deepEqual(drawingSize(852, 393, 3, 8192, true), [1278, 590]);
assert.deepEqual(drawingSize(915, 412, 2.625, 8192, true), [1373, 618]);
assert.deepEqual(drawingSize(3440, 1440, 1, 8192, false), [3440, 1440]);
assert.deepEqual(drawingSize(960, 540, 2, 8192, false), [1920, 1080]);
assert.deepEqual(drawingSize(1920, 1080, 2, 1024, true), [1024, 576]);

// Check the bytes that would reach WebGPU, including padding on an odd index count.
const joined = ({chunks, size}) => {
    const bytes = Buffer.concat(chunks);
    assert.equal(bytes.length, size);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + size);
};
const tint = 0xfe03a9, corner = [1.5, 0.125, -0.75, tint, 0, -0.5, 1, 21];
const memory = new ArrayBuffer(65537 * 32);
for (const last of [65535, 368624]) {
    const pack = packer(() => memory, true, structs);
    for (const id of [1, 2]) {
        new Float32Array(memory).set(corner);
        new Uint32Array(memory, 32).set([0, 1, last]);
        // Too many vertices for 16 bits need the wide indices.
        assert.equal(pack.upload(0, 1, 32, 3), id);
        new Uint8Array(memory).fill(0);
    }
    if (last > 65535) pack.upload(0, 65537, 0, 0);
    const {vertex, index, narrow, meshes} = pack.finish();
    assert.equal(narrow, last === 65535);
    assert.deepEqual(meshes[2], {base: 1, first: 3, length: 3});
    for (const start of [0, 24]) {
        assert.deepEqual([...new Float32Array(joined(vertex), start, 4)], [1.5, 0.125, -0.75, tint]);
        assert.deepEqual([...new Float16Array(joined(vertex), start + 16, 4)], [0, -0.5, 1, 21]);
    }
    const values = narrow ? new Uint16Array(joined(index)) : new Uint32Array(joined(index));
    assert.deepEqual([...values.slice(0, 6)], [0, 1, last, 0, 1, last]);
}

// A piece longer than a chunk goes on in the next ones, in order.
const long = new Uint8Array(new Uint32Array(CHUNK / 2).map((_, n) => n).buffer);
const wide = packer(() => long.buffer, false, structs);
wide.keep(0, 3);
wide.upload(0, CHUNK / 16 - 1, 0, 0);
wide.upload(0, 8, 0, 0);
const {vertex, kept, batches} = wide.finish();
assert.deepEqual(batches, [0, 0]);
assert.equal(kept.size, 3 * structs.Instance.bytes);
assert.equal(vertex.chunks.length, 3);
assert.deepEqual(Buffer.from(joined(vertex)), Buffer.concat([long.subarray(0, 2 * CHUNK - 32), long.subarray(0, 256)]));
console.log("Phone dimensions, packed vertices and both index widths passed");
