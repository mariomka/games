import { controllers } from "./controllers.mjs";
import { Mouse, Pad, Snapshot } from "./layout.mjs";
import { controls } from "./touch.mjs";

const codes = {
    KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyQ: 12, KeyW: 13, KeyE: 14, KeyP: 35,
    Enter: 36, Space: 49, Escape: 53, ShiftLeft: 56, ShiftRight: 60,
    ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126,
};

export function input(canvas, memory, sound, signal, touch) {
    const pads = controllers(Pad, Snapshot);
    const panel = touch ? controls(sound, signal) : null;
    let keys = 0n, pressed = 0n, commanded = 0n;
    let x = 0, y = 0, downX = 0, downY = 0, wheel = 0;
    let inside = false, moved = false, clicked = false, down = false;
    let pointerId, pendingFullscreen = false;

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
    function clear() {
        keys = pressed = commanded = 0n;
        down = clicked = inside = moved = false;
        pointerId = undefined;
        pendingFullscreen = false;
        wheel = 0;
        panel?.clear();
    }
    window.addEventListener("blur", clear, {signal});
    if (touch) {
        for (const name of ["contextmenu", "gesturestart", "gesturechange", "touchmove"]) {
            document.addEventListener(name, event => event.preventDefault(), {signal, passive: false});
        }
    }

    function point(event) {
        const rect = canvas.getBoundingClientRect();
        x = (event.clientX - rect.left) * canvas.width / rect.width;
        y = (event.clientY - rect.top) * canvas.height / rect.height;
        inside = true;
    }
    canvas.addEventListener("pointermove", e => {
        if (!e.isPrimary) return;
        point(e);
        moved = moved || e.pointerType === "touch" || !!(e.movementX || e.movementY);
    }, {signal});
    canvas.addEventListener("pointerleave", () => { inside = false; }, {signal});
    canvas.addEventListener("pointerdown", e => {
        if (e.button !== 0 || !e.isPrimary) return;
        point(e);
        if (e.pointerType !== "touch") sound();
        pointerId = e.pointerId;
        if (e.pointerType === "touch") canvas.setPointerCapture(pointerId);
        downX = x;
        downY = y;
        down = clicked = true;
    }, {signal});
    function release(event) {
        if (event.pointerType === "touch" && event.type === "pointerup") {
            sound();
            if (pendingFullscreen) toggleFullscreen();
        }
        if (event.pointerId === pointerId) {
            if (event.type === "pointercancel") clicked = false;
            down = false;
            pointerId = undefined;
            pendingFullscreen = false;
        }
    }
    window.addEventListener("pointerup", release, {signal});
    window.addEventListener("pointercancel", release, {signal});
    canvas.addEventListener("wheel", e => {
        e.preventDefault();
        wheel += e.deltaY / (e.deltaMode === 0 ? 80 : 1);
    }, {signal, passive: false});

    function poll(at) {
        const data = new DataView(memory(), at, Snapshot.bytes);
        pads.poll(data, document.hasFocus(), panel?.fingers);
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

    function toggleFullscreen() {
        pendingFullscreen = false;
        const target = touch ? document.documentElement : canvas;
        const action = document.fullscreenElement ? document.exitFullscreen() : target.requestFullscreen?.();
        if (!action || !touch) {
            action?.catch(error => console.warn(error.message));
            if (!action && touch) explainFullscreen();
        } else action.catch(explainFullscreen);
    }
    function explainFullscreen() {
        const note = document.querySelector("#fullscreen");
        if (!note) return;
        note.hidden = false;
        const dismiss = () => { note.hidden = true; };
        document.addEventListener("pointerdown", dismiss, {signal, once: true});
        setTimeout(dismiss, 4500);
    }
    function fullscreen() {
        // A touch activates the Fullscreen API on release, sometimes a frame after the menu press.
        if (touch && down) pendingFullscreen = true;
        else toggleFullscreen();
    }
    function pointer(visible) {
        const cursor = visible ? "default" : "none";
        if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    }
    return {poll, pointer, fullscreen, clear, panel, symbol: pads.symbol};
}
