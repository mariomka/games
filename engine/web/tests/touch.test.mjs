import assert from "node:assert/strict";
import { controllers } from "../controllers.mjs";
import { Fingers, localPoint } from "../touch.mjs";
import { icons } from "../touch-icons.mjs";
import { structs } from "../tools/layout.mjs";

const fingers = new Fingers();
const {Pad, Snapshot} = structs;
const data = new DataView(new ArrayBuffer(Snapshot.bytes));
const pads = controllers(Pad, Snapshot);
const at = Snapshot.pads;

const landscape = {left: 42, top: 16, right: 952};
const portrait = {left: 16, top: 42, right: 427};
assert.deepEqual(localPoint(landscape, 96, 95, false), [54, 79]);
assert.deepEqual(localPoint(portrait, 348, 96, true), [54, 79]);
assert.deepEqual(localPoint(portrait, 450, 8, true), [-34, -23]);

assert.equal(fingers.start(7, "move"), true);
assert.equal(fingers.start(8, "move"), false);
fingers.move(7, 0.75, -1.5);
fingers.start(9, "brace");
fingers.start(10, "jump");
pads.poll(data, true, fingers);
assert.equal(data.getBigUint64(at + Pad.id, true), 0x0400000000000000n);
assert.equal(data.getFloat32(at + Pad.stick_x, true), 0.75);
assert.equal(data.getFloat32(at + Pad.stick_y, true), -1);
assert.equal(data.getUint32(at + Pad.buttons, true), 3);
fingers.end(10);
assert.equal(fingers.read(), 2);
fingers.move(9, 0, 0, "jump");
assert.equal(fingers.read(), 3);
fingers.move(9, 0, 0, "reel");
assert.equal(fingers.read(), 10);
fingers.move(9, 0, 0, "brace");
assert.equal(fingers.read(), 2);
fingers.end(7);
assert.equal(fingers.read(), 2);
assert.equal(fingers.x, 0);
assert.equal(fingers.y, 0);
fingers.clear();
for (const [action, mask] of Object.entries({jump: 1, brace: 2, greet: 4, reel: 8, pause: 32, call: 64, swap: 128})) {
    assert.ok(icons[action]);
    fingers.start(1, action);
    fingers.end(1);
    assert.equal(fingers.read(), mask);
    assert.equal(fingers.read(), 0);
}
fingers.start(1, "jump");
fingers.start(2, "brace");
fingers.move(2, 0, 0, "reel");
fingers.end(2, true);
assert.equal(fingers.read(), 1);
fingers.end(1);
fingers.start(3, "pause");
fingers.end(3, true);
assert.equal(fingers.read(), 0);
fingers.start(1, "jump");
fingers.start(2, "brace");
fingers.clear();
assert.equal(fingers.read(), 0);
assert.equal(fingers.contacts.size, 0);

// A browser can recycle a pointer id whose release never reached the page.
fingers.start(4, "move");
fingers.move(4, 0.8, 0.3);
assert.equal(fingers.start(4, "move"), true);
assert.deepEqual([fingers.x, fingers.y], [0, 0]);
fingers.move(4, -0.5, 0);
fingers.start(4, "jump");
assert.deepEqual([fingers.x, fingers.y, fingers.read()], [0, 0, 1]);
fingers.start(4, "brace");
fingers.start(4, "reel");
assert.equal(fingers.read(), 8);
fingers.clear();

const devices = Array.from({length: 4}, (_, index) => ({
    id: "Xbox", index, connected: true, mapping: "standard",
    axes: [0, 0], buttons: [{pressed: true}],
}));
Object.defineProperty(navigator, "getGamepads", {value: () => devices, configurable: true});
try {
    fingers.start(2, "reel");
    pads.poll(data, true, fingers);
    assert.equal(data.getUint32(Snapshot.pad_count, true), 4);
    assert.equal(data.getUint32(at + Pad.buttons, true), 8);
    assert.equal(data.getUint32(at + Pad.bytes + Pad.buttons, true), 1);
    const other = data.getBigUint64(at + Pad.bytes + Pad.id, true);
    assert.notEqual(other, fingers.id);
    assert.notEqual(other, data.getBigUint64(at + Pad.bytes * 2 + Pad.id, true));
    pads.poll(data, true);
    assert.equal(data.getBigUint64(at + Pad.id, true), other);
    assert.equal(data.getUint32(Snapshot.pad_count, true), 4);
    assert.equal(pads.symbol("@:jump"), "@:jump");
} finally {
    delete navigator.getGamepads;
}
console.log("Touch combinations, tap latching, two-thumb bracing and mixed seats passed");
