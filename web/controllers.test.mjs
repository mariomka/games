import assert from "node:assert/strict";
import { controllers } from "../engine/web/controllers.mjs";
import { structs } from "./layout.mjs";

const {Pad, Snapshot} = structs;
const data = new DataView(new ArrayBuffer(Snapshot.bytes));
let devices = [];
const pads = controllers(Pad, Snapshot);
const read = index => {
    const at = Snapshot.pads + index * Pad.bytes;
    return {
        id: data.getBigUint64(at + Pad.id, true),
        x: data.getFloat32(at + Pad.stick_x, true),
        y: data.getFloat32(at + Pad.stick_y, true),
        buttons: data.getUint32(at + Pad.buttons, true),
    };
};
function pad(index, id, held = [], axes = [0, 0]) {
    const buttons = Array.from({length: 17}, (_, i) => ({pressed: held.includes(i)}));
    return {index, id, buttons, axes, mapping: "standard", connected: true};
}

Object.defineProperty(navigator, "getGamepads", {value: () => devices, configurable: true});
try {
    const first = pad(1, "Xbox", [0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 14], [-0.5, 0.25]);
    const second = pad(3, "Vendor: 054c", [6, 7, 8, 16], [0.5, 0.75]);
    devices = [null, first, {...pad(2, "unknown"), mapping: ""}, second];
    pads.poll(data, true);
    assert.equal(data.getUint32(Snapshot.pad_count, true), 2);
    assert.deepEqual(read(0), {id: 1n, x: -1, y: 0.75, buttons: 511});
    assert.deepEqual(read(1), {id: 2n, x: 0.5, y: -0.75, buttons: 0});
    assert.equal(pads.symbol("@a"), "cross");
    devices[1] = null;
    pads.poll(data, true);
    assert.equal(read(0).id, 2n);
    devices[1] = first;
    pads.poll(data, false);
    assert.deepEqual(read(0), {id: 1n, x: 0, y: 0, buttons: 0});
    for (const [bit, button] of [0, 1, 2, 3, 5, 9, 10, 11, 4].entries()) {
        devices = [null, pad(1, "Xbox", [button])];
        pads.poll(data, true);
        assert.equal(read(0).buttons, 1 << bit);
        assert.equal(pads.symbol("@a"), "A");
    }
    devices[1] = pad(1, "Switch Pro", [13, 15]);
    pads.poll(data, true);
    assert.deepEqual(read(0), {id: 3n, x: 1, y: -1, buttons: 0});
    assert.equal(pads.symbol("@a"), "B");
    devices = Array.from({length: 6}, (_, i) => pad(i, "Xbox"));
    pads.poll(data, true);
    assert.equal(data.getUint32(Snapshot.pad_count, true), 4);
    devices = [];
    pads.poll(data, true);
    assert.equal(data.getUint32(Snapshot.pad_count, true), 0);
} finally {
    delete navigator.getGamepads;
}
console.log("Standard controllers, button bits, focus and reconnection passed");
