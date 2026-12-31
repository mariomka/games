// W3C standard layout into the same Pad bits as readPad in engine/mac/host.m.
// GCController adds the D-pad to the left stick, clamps each axis and takes up as positive.
const order = [0, 1, 2, 3, 5, 9, 10, 11, 4];
// Chrome's MapperDragonRiseGeneric maps the hat and sticks but preserves the USB
// Joystick's clockwise faces: top, right, bottom, left. Other boards share this VID/PID.
const joystick = [2, 1, 3, 0, 5, 9, 10, 11, 4];
const microntek = /^(?:Microntek\s+)?USB\s+Joystick\s*\((?:STANDARD GAMEPAD )?Vendor: 0079 Product: 0006\)$/i;
const hat = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
const clamp = value => Math.max(-1, Math.min(1, value));
const common = {
    "@a": "A", "@b": "B", "@x": "X", "@y": "Y", "@lb": "LB", "@rb": "RB",
    "@left": "L3", "@right": "R3", "@stick": "stick", "@menu": "menu",
};
const sony = {...common, "@a": "cross", "@b": "circle", "@x": "square", "@y": "triangle", "@lb": "L1", "@rb": "R1"};
const nintendo = {...common, "@a": "B", "@b": "A", "@x": "Y", "@y": "X", "@lb": "L", "@rb": "R", "@menu": "+"};
const positions = {"@a": "south", "@b": "east", "@x": "west", "@y": "north"};
const generic = {...common, ...positions, "@lb": "L", "@rb": "R"};
const numbered = {...generic, "@lb": "L1", "@rb": "R1", "@menu": "Start"};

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
// Chromium moves L of the left one and R of the right one to 8.
const single = [0, 1, 8, 2, 5, 9, 10, 3, 4];
const pair = [
    {side: left, keys: [14, 13, 4, 12, 19, 8, 10, 15, 18]},
    {side: right, keys: [1, 3, 5, 0, 21, 9, 11, 2, 20]},
];
const soloLeft = [{side: left, keys: single}], soloRight = [{side: right, keys: single}];
function halves(pad) {
    if (!pad?.connected || pad.mapping !== "standard") return;
    const product = /Vendor: 057e Product: (200[67e])/i.exec(pad.id)?.[1].toLowerCase();
    if (product === "2006" && pad.axes.length === 2) return soloLeft;
    if (product === "2007" && pad.axes.length === 2) return soloRight;
    if (product === "200e" && pad.axes.length === 4 && pad.buttons.length >= 22) return pair;
}

function buttonOrder(pad) {
    const standard = pad.mapping === "standard";
    const mapped = standard && pad.buttons.length === 16 && pad.axes.length === 4;
    const raw = pad.mapping === "" && pad.buttons.length === 12 && pad.axes.length === 10;
    if ((mapped || raw) && microntek.test(pad.id)) return joystick;
    return standard ? order : undefined;
}

function symbols(id, keys) {
    if (keys === joystick) return numbered;
    if (/054c|dualsense|dualshock|playstation|sony/i.test(id)) return sony;
    if (/057e|nintendo|switch pro/i.test(id)) return nintendo;
    if (/045e|xbox|xinput|microsoft/i.test(id)) return common;
    return generic;
}

export function controllers(Pad, Snapshot, motors) {
    const capacity = (Snapshot.pad_count - Snapshot.pads) / Pad.bytes;
    const slots = new Map();
    const halvesBySide = new Map([[left, []], [right, []]]);
    let next = 1n, current, available = true, showPositions = false;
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
    function poll(data, focused, screen) {
        let count = 0, first, found = false;
        showPositions = false;
        let pads = [];
        if (available) {
            try {
                pads = navigator.getGamepads?.() ?? [];
            } catch {
                available = false;
            }
        }
        motors?.begin();
        function put(id, x, y, buttons, device) {
            const at = Snapshot.pads + count * Pad.bytes;
            data.setBigUint64(at + Pad.id, id, true);
            data.setFloat32(at + Pad.stick_x, x, true);
            data.setFloat32(at + Pad.stick_y, y, true);
            data.setUint32(at + Pad.buttons, buttons, true);
            if (motors) data.setUint32(at + Pad.can_vibrate, device && motors.connect(id, device) ? 1 : 0, true);
            count++;
        }
        if (screen) put(screen.id, screen.x, screen.y, screen.read());
        for (const pad of pads) {
            if (!pad?.connected) continue;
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
            const keys = buttonOrder(pad);
            if (!keys) continue;
            let slot = slots.get(pad.index);
            if (slot?.name !== pad.id || slot.keys !== keys) {
                slot = {name: pad.id, id: next++, keys, symbols: symbols(pad.id, keys)};
                slots.set(pad.index, slot);
            }
            first ??= slot;
            const differentFaces = first.symbols !== slot.symbols;
            showPositions ||= differentFaces || slot.symbols === numbered || slot.symbols === generic;
            const buttons = bits(keys);
            let dx = held(15) - held(14), dy = held(12) - held(13);
            // The unconverted HID hat is axis 9. Neutral is outside [-1, 1] or zero at startup.
            const dir = pad.axes[9];
            const hasHat = pad.mapping === "" && dir !== 0 && Math.abs(dir) <= 1;
            if (hasHat) [dx, dy] = hat[Math.round((dir + 1) * 3.5)];
            const x = focused ? clamp(pad.axes[0] + dx) : 0;
            const y = focused ? clamp(-pad.axes[1] + dy) : 0;
            if (buttons || Math.abs(x) > 0.2 || Math.abs(y) > 0.2) current = slot;
            found ||= slot === current;
            put(slot.id, x, y, buttons, pad);
            if (count === capacity) break;
        }
        motors?.end();
        if (!found) current = first;
        data.setUint32(Snapshot.pad_count, count, true);
        return pads;
    }
    function symbol(name) {
        // The game shares face prompts between pads. Positions work for both players.
        if (showPositions && positions[name]) return positions[name];
        return joySymbols[name] ?? (current?.symbols ?? common)[name] ?? name;
    }
    const bindings = pad => halves(pad) ? undefined : buttonOrder(pad);
    return {poll, symbol, bindings};
}
