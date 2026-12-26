// W3C standard layout into the same Pad bits as readPad in engine/mac/host.m.
// GCController adds the D-pad to the left stick, clamps each axis and takes up as positive.
const order = [0, 1, 2, 3, 5, 9, 10, 11, 4];
const clamp = value => Math.max(-1, Math.min(1, value));
const common = {
    "@a": "A", "@b": "B", "@y": "Y", "@lb": "LB", "@rb": "RB",
    "@left": "L3", "@right": "R3", "@stick": "stick", "@menu": "menu",
};
const sony = {...common, "@a": "cross", "@b": "circle", "@y": "triangle", "@lb": "L1", "@rb": "R1"};
const nintendo = {...common, "@a": "B", "@b": "A", "@y": "X", "@lb": "L", "@rb": "R", "@menu": "+"};

// engine.joy_con.button has already chosen the physical button on each sideways controller.
const joySymbols = {
    "@:arrowtriangle.up.fill": "↑", "@:arrowtriangle.down.fill": "↓",
    "@:arrowtriangle.left.fill": "←", "@:arrowtriangle.right.fill": "→",
    "@:a.circle.fill": "A", "@:b.circle.fill": "B", "@:x.circle.fill": "X", "@:y.circle.fill": "Y",
    "@:minus.circle.fill": "−", "@:plus.circle.fill": "+",
    "@:l.joystick.fill": "stick", "@:r.joystick.fill": "stick",
    "@:l.joystick.press.down.fill": "L3", "@:r.joystick.press.down.fill": "R3",
};

// Chromium's NintendoController rotates a single half. A wireless pair instead exposes
// both upright sticks, Capture at 17 and left SL/SR then right SL/SR at 18–21.
export const left = 1n << 56n, right = 2n << 56n;
const single = [0, 1, -1, 2, 5, 9, 10, 3, 4];
const pair = [
    {side: left, keys: [14, 13, -1, 12, 19, 8, 10, 15, 18]},
    {side: right, keys: [1, 3, -1, 0, 21, 9, 11, 2, 20]},
];
const soloLeft = [{side: left, keys: single}], soloRight = [{side: right, keys: single}];
function halves(pad) {
    if (!pad?.connected || pad.mapping !== "standard") return;
    const product = /Vendor: 057e Product: (200[67e])/i.exec(pad.id)?.[1].toLowerCase();
    if (product === "2006" && pad.axes.length === 2) return soloLeft;
    if (product === "2007" && pad.axes.length === 2) return soloRight;
    if (product === "200e" && pad.axes.length === 4 && pad.buttons.length >= 22) return pair;
}

function symbols(id) {
    if (/054c|dualsense|dualshock|playstation|sony/i.test(id)) return sony;
    if (/057e|nintendo|switch pro/i.test(id)) return nintendo;
    return common;
}

export function controllers(Pad, Snapshot) {
    const capacity = (Snapshot.pad_count - Snapshot.pads) / Pad.bytes;
    const slots = new Map();
    const halvesBySide = new Map([[left, []], [right, []]]);
    let next = 1n, current, available = true;
    // Chrome can replace a pair with its surviving half in another slot. Keep that
    // seat, without taking it from another connected controller of the same kind.
    function identity(side, index, pads) {
        const indices = halvesBySide.get(side);
        let seat = indices.indexOf(index);
        if (seat < 0) {
            seat = indices.findIndex(old => !halves(pads[old])?.some(half => half.side === side));
            if (seat < 0) seat = indices.length;
            indices[seat] = index;
        }
        return side | BigInt(seat + 1);
    }
    function poll(data, focused) {
        let count = 0, first, found = false;
        let pads = [];
        if (available) {
            try {
                pads = navigator.getGamepads?.() ?? [];
            } catch {
                available = false;
            }
        }
        function put(id, x, y, buttons) {
            const at = Snapshot.pads + count * Pad.bytes;
            data.setBigUint64(at + Pad.id, id, true);
            data.setFloat32(at + Pad.stick_x, x, true);
            data.setFloat32(at + Pad.stick_y, y, true);
            data.setUint32(at + Pad.buttons, buttons, true);
            count++;
        }
        for (const pad of pads) {
            if (!pad?.connected || pad.mapping !== "standard") continue;
            const held = index => focused && pad.buttons[index]?.pressed ? 1 : 0;
            function bits(keys) {
                let mask = 0;
                for (let bit = 0; bit < keys.length; bit++) mask |= held(keys[bit]) << bit;
                return mask;
            }
            const parts = halves(pad);
            if (parts) {
                for (const {side, keys} of parts) {
                    const [lx, ly, rx, ry] = pad.axes;
                    const separate = parts !== pair;
                    const x = separate ? lx : side === left ? ly : -ry;
                    const y = separate ? -ly : side === left ? lx : -rx;
                    put(identity(side, pad.index, pads), focused ? x : 0, focused ? y : 0, bits(keys));
                    if (count === capacity) break;
                }
                if (count === capacity) break;
                continue;
            }
            let slot = slots.get(pad.index);
            if (slot?.name !== pad.id) {
                slot = {name: pad.id, id: next++, symbols: symbols(pad.id)};
                slots.set(pad.index, slot);
            }
            first ??= slot;
            const buttons = bits(order);
            const x = focused ? clamp(pad.axes[0] + held(15) - held(14)) : 0;
            const y = focused ? clamp(-pad.axes[1] + held(12) - held(13)) : 0;
            if (buttons || Math.abs(x) > 0.2 || Math.abs(y) > 0.2) current = slot;
            found ||= slot === current;
            put(slot.id, x, y, buttons);
            if (count === capacity) break;
        }
        if (!found) current = first;
        data.setUint32(Snapshot.pad_count, count, true);
    }
    const symbol = name => joySymbols[name] ?? (current?.symbols ?? common)[name] ?? name;
    return {poll, symbol};
}
