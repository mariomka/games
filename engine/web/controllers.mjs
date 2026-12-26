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

function symbols(id) {
    if (/054c|dualsense|dualshock|playstation|sony/i.test(id)) return sony;
    if (/057e|nintendo|switch pro/i.test(id)) return nintendo;
    return common;
}

export function controllers(Pad, Snapshot) {
    const capacity = (Snapshot.pad_count - Snapshot.pads) / Pad.bytes;
    const slots = new Map();
    let next = 1n, current, available = true;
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
        for (const pad of pads) {
            if (!pad?.connected || pad.mapping !== "standard") continue;
            let slot = slots.get(pad.index);
            if (slot?.name !== pad.id) {
                slot = {name: pad.id, id: next++, symbols: symbols(pad.id)};
                slots.set(pad.index, slot);
            }
            first ??= slot;
            const held = index => focused && pad.buttons[index]?.pressed ? 1 : 0;
            let buttons = 0;
            for (let bit = 0; bit < order.length; bit++) buttons |= held(order[bit]) << bit;
            const x = focused ? clamp(pad.axes[0] + held(15) - held(14)) : 0;
            const y = focused ? clamp(-pad.axes[1] + held(12) - held(13)) : 0;
            if (buttons || Math.abs(x) > 0.2 || Math.abs(y) > 0.2) current = slot;
            found ||= slot === current;
            const at = Snapshot.pads + count * Pad.bytes;
            data.setBigUint64(at + Pad.id, slot.id, true);
            data.setFloat32(at + Pad.stick_x, x, true);
            data.setFloat32(at + Pad.stick_y, y, true);
            data.setUint32(at + Pad.buttons, buttons, true);
            if (++count === capacity) break;
        }
        if (!found) current = first;
        data.setUint32(Snapshot.pad_count, count, true);
    }
    const symbol = name => (current?.symbols ?? common)[name] ?? name;
    return {poll, symbol};
}
