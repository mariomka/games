import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { layout, structs } from "../tools/layout.mjs";

registerHooks({resolve(name, context, next) {
    if (name === "./layout.mjs") return {url: "data:text/javascript," + encodeURIComponent(layout), shortCircuit: true};
    return next(name, context);
}});

// Every letter is half its size wide. Keep where the panel and the words land.
const drawn = {boxes: [], words: []};
let scale = 1, size = 0;
const fake = {
    set font(value) { size = Number(value.match(/([\d.]+)px/)[1]); },
    measureText: text => ({width: text.length * size * 0.5}),
    scale: x => { scale *= x; },
    save() {}, restore() { scale = 1; },
    roundRect: (x, y, wide) => drawn.boxes.push([x, x + wide]),
    fillText: (text, x) => drawn.words.push([x * scale, (x + text.length * size * 0.5) * scale]),
};
const ctx = new Proxy(fake, {
    get: (all, name) => all[name] ?? (() => {}),
    set: (all, name, value) => { all[name] = value; return true; },
});
globalThis.Path2D ??= class {};
globalThis.OffscreenCanvas ??= class { getContext() { return ctx; } };
const { page } = await import("../page.mjs");

const HUGGED = 2;
function paperBeside(text, wide) {
    drawn.boxes.length = drawn.words.length = 0;
    const memory = new ArrayBuffer(structs.Label.bytes + 512);
    const data = new DataView(memory);
    const at = structs.Label;
    [0, 0, wide, 60].forEach((value, n) => data.setFloat32(at.rect + n * 4, value, true));
    data.setFloat32(at.panel + 12, 1, true);
    data.setFloat32(at.size, 20, true);
    data.setUint32(at.align, HUGGED, true);
    const bytes = new TextEncoder().encode(text);
    data.setUint32(at.length, bytes.length, true);
    new Uint8Array(memory).set(bytes, structs.Label.bytes);
    const pictures = {missing: 0, prepare: () => true, get: () => undefined};
    page({width: 1000, height: 1000}, () => memory, pictures, () => {}, name => name).write(0, 1, structs.Label.bytes, bytes.length);
    const [left, right] = drawn.boxes.at(-1);
    return Math.min(...drawn.words.map(([from]) => from - left), ...drawn.words.map(([, to]) => right - to));
}
// A row as long as the strip once left the words on the very edge of their paper.
for (let letters = 4; letters < 90; letters++) {
    const margin = paperBeside("abc ".repeat(letters / 4) + "a".repeat(letters % 4), 500);
    assert.ok(margin >= 20 * 0.8, letters + " letters leave " + margin + " of paper");
}

// Replacing a controller in the same slot leaves the Blood page and its button tokens unchanged.
{
    const key = new TextEncoder().encode("[2:@a]");
    const {Label} = structs;
    const memory = new ArrayBuffer(Label.bytes + key.length);
    const data = new DataView(memory);
    [0, 0, 180, 60].forEach((value, n) => data.setFloat32(Label.rect + n * 4, value, true));
    data.setFloat32(Label.size, 20, true);
    data.setUint32(Label.length, key.length, true);
    new Uint8Array(memory).set(key, Label.bytes);
    const pictures = {missing: 0, prepare: () => true};
    let jump = "A", uploads = 0;
    const sheet = page({width: 1000, height: 1000}, () => memory, pictures, () => uploads++, () => jump);
    sheet.write(0, 1, Label.bytes, key.length);
    sheet.refresh();
    assert.equal(uploads, 1);
    jump = "B";
    sheet.refresh();
    assert.equal(uploads, 2);
    sheet.refresh();
    assert.equal(uploads, 2);
    sheet.write(0, 0, Label.bytes, 0);
    jump = "A";
    sheet.refresh();
    assert.equal(uploads, 3);
}
