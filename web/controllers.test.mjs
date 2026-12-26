import assert from "node:assert/strict";
import { controllers, left, right } from "../engine/web/controllers.mjs";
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
function pad(index, id, held = [], axes = [0, 0], count = 17) {
    const buttons = Array.from({length: count}, (_, i) => ({pressed: held.includes(i)}));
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

    const joy = product => "Joy-Con (STANDARD GAMEPAD Vendor: 057e Product: " + product + ")";
    const joined = keys => pad(0, joy("200e"), keys, [0.25, 0.75, -0.5, 1], 22);
    const check = () => {
        pads.poll(data, true);
        return data.getUint32(Snapshot.pad_count, true);
    };
    // Both sticks point up and to different sides when the rail is on top.
    devices = [joined([6, 7, 16, 17])];
    assert.equal(check(), 2);
    assert.deepEqual(read(0), {id: left | 1n, x: 0.75, y: 0.25, buttons: 0});
    assert.deepEqual(read(1), {id: right | 1n, x: -1, y: 0.5, buttons: 0});
    const actions = [1, 2, 8, 128, 256, 16, 32, 64]; // Bottom, right, left, top, SL, SR, menu, stick.
    for (const [i, expected] of actions.entries()) {
        const leftKey = [14, 13, 12, 15, 18, 19, 8, 10][i];
        const rightKey = [1, 3, 0, 2, 20, 21, 9, 11][i];
        for (const [side, key] of [leftKey, rightKey].entries()) {
            devices = [joined([key])];
            assert.equal(check(), 2);
            assert.equal(read(side).buttons, expected);
            assert.equal(read(1 - side).buttons, 0);
        }
        const single = [0, 1, 2, 3, 4, 5, 9, 10][i];
        devices = [pad(0, joy("2006"), [single]), pad(1, joy("2007"), [single])];
        assert.equal(check(), 2);
        assert.equal(read(0).buttons, expected);
        assert.equal(read(1).buttons, expected);
    }
    devices = [null, null, pad(2, joy("2007"), [4, 5], [-0.5, -0.25])];
    assert.equal(check(), 1);
    assert.deepEqual(read(0), {id: right | 1n, x: -0.5, y: 0.25, buttons: 272});
    devices = [joined([1, 14])];
    assert.equal(check(), 2);
    assert.equal(read(1).id, right | 1n);
    pads.poll(data, false);
    assert.deepEqual(read(0), {id: left | 1n, x: 0, y: 0, buttons: 0});
    assert.deepEqual(read(1), {id: right | 1n, x: 0, y: 0, buttons: 0});
    devices = [pad(0, joy("2006")), pad(1, joy("2006"))];
    assert.equal(check(), 2);
    const secondLeft = read(1).id;
    assert.notEqual(read(0).id, secondLeft);
    devices[0] = null;
    assert.equal(check(), 1);
    assert.equal(read(0).id, secondLeft);
    // A USB grip lacks the four rail buttons and stays one standard controller.
    devices = [pad(0, joy("200e"), [1], [0, 0, 0, 0], 18)];
    assert.equal(check(), 1);
    assert.equal(read(0).buttons, 2);
    assert.equal(pads.symbol("@:arrowtriangle.down.fill"), "↓");
    assert.equal(pads.symbol("@:a.circle.fill"), "A");
    assert.equal(pads.symbol("@:r.joystick.fill"), "stick");
    assert.equal(pads.symbol("@:l.joystick.press.down.fill"), "L3");
} finally {
    delete navigator.getGamepads;
}
console.log("Standard controllers, separate Joy-Con, button bits, focus and reconnection passed");
