import { controllers } from "./controllers.mjs";
import { Mouse, Pad, Snapshot } from "./layout.mjs";

const codes = {
    KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyQ: 12, KeyW: 13, KeyE: 14, KeyP: 35,
    Enter: 36, Space: 49, Escape: 53, ShiftLeft: 56, ShiftRight: 60,
    ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126,
};

export function input(canvas, memory, sound, signal) {
    const pads = controllers(Pad, Snapshot);
    let keys = 0n, pressed = 0n, commanded = 0n;
    let x = 0, y = 0, downX = 0, downY = 0, wheel = 0;
    let inside = false, moved = false, clicked = false, down = false;

    window.addEventListener("keydown", event => {
        if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) sound();
        if (event.altKey || !(event.code in codes)) return;
        const bit = 1n << BigInt(codes[event.code]);
        if (event.metaKey || event.ctrlKey) {
            if (event.code !== "KeyP") return;
            if (!event.repeat) commanded |= bit;
        } else {
            keys |= bit;
            if (!event.repeat) pressed |= bit;
        }
        event.preventDefault();
    }, {signal});
    window.addEventListener("keyup", event => {
        if (event.code in codes) keys &= ~(1n << BigInt(codes[event.code]));
    }, {signal});
    window.addEventListener("blur", () => {
        keys = pressed = commanded = 0n;
        down = clicked = inside = moved = false;
        wheel = 0;
    }, {signal});

    function point(event) {
        const rect = canvas.getBoundingClientRect();
        x = (event.clientX - rect.left) * canvas.width / rect.width;
        y = (event.clientY - rect.top) * canvas.height / rect.height;
        inside = true;
    }
    canvas.addEventListener("pointermove", e => {
        point(e);
        moved = moved || !!(e.movementX || e.movementY);
    }, {signal});
    canvas.addEventListener("pointerleave", () => { inside = false; }, {signal});
    canvas.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        point(e);
        sound();
        downX = x;
        downY = y;
        down = clicked = true;
    }, {signal});
    window.addEventListener("pointerup", () => { down = false; }, {signal});
    window.addEventListener("pointercancel", () => { down = false; }, {signal});
    canvas.addEventListener("wheel", e => {
        e.preventDefault();
        wheel += e.deltaY / (e.deltaMode === 0 ? 80 : 1);
    }, {signal, passive: false});

    function poll(at) {
        const data = new DataView(memory(), at, Snapshot.bytes);
        pads.poll(data, document.hasFocus());
        const held = keys | pressed;
        data.setBigUint64(Snapshot.keys, BigInt.asUintN(64, held), true);
        data.setBigUint64(Snapshot.keys + 8, held >> 64n, true);
        data.setBigUint64(Snapshot.commanded, commanded, true);
        data.setUint32(Snapshot.width, canvas.width, true);
        data.setUint32(Snapshot.height, canvas.height, true);
        const mouse = Snapshot.mouse;
        data.setFloat32(mouse + Mouse.x, x, true);
        data.setFloat32(mouse + Mouse.y, y, true);
        data.setFloat32(mouse + Mouse.pressed_x, downX, true);
        data.setFloat32(mouse + Mouse.pressed_y, downY, true);
        data.setFloat32(mouse + Mouse.wheel, wheel, true);
        data.setUint32(mouse + Mouse.is_inside, inside, true);
        data.setUint32(mouse + Mouse.has_moved, moved, true);
        data.setUint32(mouse + Mouse.has_pressed, clicked, true);
        data.setUint32(mouse + Mouse.is_down, down, true);
        pressed = commanded = 0n;
        moved = clicked = false;
        wheel = 0;
    }

    function fullscreen() {
        const action = document.fullscreenElement ? document.exitFullscreen() : canvas.requestFullscreen?.();
        action?.catch(error => console.warn(error.message));
    }
    function pointer(visible) {
        const cursor = visible ? "default" : "none";
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
    return {poll, pointer, fullscreen, symbol: pads.symbol};
}
