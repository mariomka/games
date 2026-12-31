import assert from "node:assert/strict";
import { controllers, left, right } from "../controllers.mjs";
import { structs } from "../tools/layout.mjs";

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
    assert.equal(pads.symbol("@a"), "south");
    assert.equal(pads.symbol("@lb"), "L1");
    devices[1] = null;
    pads.poll(data, true);
    assert.equal(read(0).id, 2n);
    assert.equal(pads.symbol("@a"), "cross");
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
    // Both coloured jump prompts share a glyph. Either pad can be the last one used.
    for (const active of [0, 1]) {
        devices = [pad(0, "Switch Pro", active === 0 ? [0] : []), pad(1, "Xbox", active === 1 ? [0] : [])];
        pads.poll(data, true);
        assert.deepEqual(["@a", "@b", "@x", "@y"].map(pads.symbol), ["south", "east", "west", "north"]);
    }
    devices[1] = pad(1, "Switch Pro", [0]);
    pads.poll(data, true);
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
    const actions = [1, 2, 8, 128, 256, 16, 32, 64, 4]; // Bottom, right, left, top, SL, SR, menu, stick, L or R.
    for (const [i, expected] of actions.entries()) {
        const leftKey = [14, 13, 12, 15, 18, 19, 8, 10, 4][i];
        const rightKey = [1, 3, 0, 2, 20, 21, 9, 11, 5][i];
        for (const [side, key] of [leftKey, rightKey].entries()) {
            devices = [joined([key])];
            assert.equal(check(), 2);
            assert.equal(read(side).buttons, expected);
            assert.equal(read(1 - side).buttons, 0);
        }
        const single = [0, 1, 2, 3, 4, 5, 9, 10, 8][i];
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

    // USB Joystick 0079:0006, bcdDevice 0107. This is the 8-byte idle input report
    // recorded on the Mac. Replay one switch at a time in its 12-bit HID button field.
    const idle = Uint8Array.of(0x80, 0x80, 0x00, 0x80, 0x80, 0x0f, 0x00, 0x00);
    const dpad = [[12], [12, 15], [15], [13, 15], [13], [13, 14], [14], [12, 14]];
    function joystick(held = [], hat = 15, mapping = "standard") {
        const bytes = idle.slice();
        const mask = held.reduce((bits, i) => bits | 1 << i, 0);
        bytes[5] = hat | mask << 4;
        bytes[6] = mask >> 4;
        const buttons = [];
        for (let i = 0; i < 12; i++) {
            if ((bytes[5] >> 4 | bytes[6] << 4) & 1 << i) buttons.push(i);
        }
        // Chromium's MapperDragonRiseGeneric converts the hat to buttons 12–15.
        // It leaves the 12 hardware buttons in their original order.
        const direction = bytes[5] & 15;
        const axis = i => bytes[i] * 2 / 255 - 1;
        const raw = mapping === "";
        const axes = raw ? [axis(0), axis(1), axis(3), 0, 0, axis(4), 0, 0, 0, direction * 2 / 7 - 1]
            : [axis(0), axis(1), axis(3), axis(4)];
        if (!raw) buttons.push(...(dpad[direction] ?? []));
        const id = "USB Joystick           (" + (raw ? "" : "STANDARD GAMEPAD ") + "Vendor: 0079 Product: 0006)";
        return {...pad(0, id, buttons, axes, raw ? 12 : 16), mapping};
    }
    function press(device) {
        devices = [device];
        assert.equal(check(), 1);
        return read(0);
    }
    // Physical order: bottom, right, left, top, R1, Start, L3, R3, L1.
    const directions = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
    const reports = [
        [joystick(), [2, 1, 3, 0, 5, 9, 10, 11, 4], ["south", "east", "west", "north"]],
        [joystick([], 15, ""), [2, 1, 3, 0, 5, 9, 10, 11, 4], ["south", "east", "west", "north"]],
        // Chrome on macOS uses the GameController vendor name without USB IDs here.
        [pad(0, "Xbox Wireless Controller (STANDARD GAMEPAD)", [], [0, 0, 0, 0]),
            [0, 1, 2, 3, 5, 9, 10, 11, 4], ["A", "B", "X", "Y"]],
        [pad(0, "DualSense Wireless Controller (STANDARD GAMEPAD)", [], [0, 0, 0, 0]),
            [0, 1, 2, 3, 5, 9, 10, 11, 4], ["cross", "circle", "square", "triangle"]],
        [pad(0, "Wireless Controller (STANDARD GAMEPAD)", [], [0, 0, 0, 0]),
            [0, 1, 2, 3, 5, 9, 10, 11, 4], ["south", "east", "west", "north"]],
        [pad(0, "Switch Pro (STANDARD GAMEPAD Vendor: 057e Product: 2009)", [], [0, 0, 0, 0]),
            [0, 1, 2, 3, 5, 9, 10, 11, 4], ["B", "A", "Y", "X"]],
    ];
    for (const [device, keys, faces] of reports) {
        const active = (pressed, hat = 15) => {
            if (device.id.startsWith("USB Joystick")) return joystick(pressed, hat, device.mapping);
            return pad(0, device.id, [...pressed, ...(dpad[hat] ?? [])], device.axes);
        };
        const before = press(device);
        assert.equal(before.buttons, 0);
        for (const [bit, key] of keys.entries()) {
            const result = press(active([key]));
            assert.equal(result.buttons, 1 << bit, device.id + " button " + key);
            assert.equal(result.id, before.id);
        }
        assert.deepEqual(["@a", "@b", "@x", "@y"].map(pads.symbol), faces);
        assert.equal(press(active([6, 7, 8])).buttons, 0);
        assert.equal(press(active([keys[0], keys[4], keys[8]])).buttons, 273);
        assert.ok(Math.abs(before.x) < 0.01 && Math.abs(before.y) < 0.01);
        for (const [hat, [x, y]] of directions.entries()) {
            const result = press(active([], hat));
            assert.ok(Math.abs(result.x - x) < 0.01 && Math.abs(result.y - y) < 0.01, device.id + " hat " + hat);
            assert.equal(result.buttons, 0);
        }
        const pushed = press({...device, axes: [0.25, -0.5, ...device.axes.slice(2)]});
        assert.equal(pushed.x, 0.25);
        assert.equal(pushed.y, 0.5);
        pads.poll(data, false);
        assert.deepEqual(read(0), {id: before.id, x: 0, y: 0, buttons: 0});
    }
    devices = [joystick([2, 4], 1), pad(1, joy("2006"), [0, 5])];
    assert.equal(check(), 2);
    const numbered = read(0);
    assert.equal(numbered.buttons, 257);
    assert.equal(numbered.x, 1);
    assert.equal(read(1).buttons, 17);
    assert.deepEqual(["@lb", "@rb", "@menu", "@left", "@right"].map(pads.symbol), ["L1", "R1", "Start", "L3", "R3"]);
    devices[0] = null;
    assert.equal(check(), 1);
    assert.equal(press(joystick()).id, numbered.id);
    // Both players see the same face prompt. A press on the other pad must not
    // replace the numbered pad's position with a letter it doesn't have.
    devices = [joystick(), pad(1, "Xbox", [0])];
    assert.equal(check(), 2);
    assert.equal(pads.symbol("@a"), "south");
    devices[0] = null;
    assert.equal(check(), 1);
    assert.equal(pads.symbol("@a"), "A");
    // The VID/PID is shared by other firmware. Do not repair it by number alone.
    const other = joystick([0]);
    assert.equal(press({...other, id: other.id.replace("USB Joystick", "Arcade Stick")}).buttons, 1);
    assert.equal(press({...other, id: other.id.replace("0079", "054c")}).buttons, 1);
    assert.equal(press({...other, axes: [0, 0]}).buttons, 1);
    const raw = joystick([0], 15, "");
    devices = [{...raw, id: "Unknown joystick"}, {...raw, axes: [0, 0]}];
    assert.equal(check(), 0);
} finally {
    delete navigator.getGamepads;
}
console.log("Microntek, Xbox, PlayStation, Switch Pro, separate Joy-Con, focus and reconnection passed");
