import assert from "node:assert/strict";
import { Packed } from "../engine/web/packed.mjs";
import { drawingSize, isPhone } from "./display.mjs";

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
const device = {createBuffer({size}) {
    const bytes = new ArrayBuffer(size);
    return {getMappedRange: () => bytes, unmap() {}};
}};
const tint = 0xfe03a9;
const data = new Float32Array([1.5, 0.125, -0.75, tint, 0, -0.5, 1, 21]);
const vertices = new Packed();
assert.equal(vertices.compact(data.buffer, 0, 1), 0);
assert.equal(vertices.compact(data.buffer, 0, 1), 1);
data.fill(0);
const bytes = vertices.upload(device, 0).getMappedRange();
assert.equal(bytes.byteLength, 48);
for (const start of [0, 24]) {
    assert.deepEqual([...new Float32Array(bytes, start, 4)], [1.5, 0.125, -0.75, tint]);
    assert.deepEqual([...new Float16Array(bytes, start + 16, 4)], [0, -0.5, 1, 21]);
}
for (const narrow of [false, true]) {
    const indices = new Packed();
    const last = narrow ? 65535 : 368624;
    indices.add(Uint32Array.of(0, 1, last).buffer, 0, 3, 4);
    const bytes = indices.upload(device, 0, 0, narrow).getMappedRange();
    assert.equal(bytes.byteLength, narrow ? 8 : 12);
    const values = narrow ? new Uint16Array(bytes) : new Uint32Array(bytes);
    assert.deepEqual([...values.slice(0, 3)], [0, 1, last]);
}
console.log("Phone dimensions, packed vertices and both index widths passed");
