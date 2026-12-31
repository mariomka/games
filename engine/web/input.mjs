import { controllers } from "./controllers.mjs";
import { Mouse, Pad, Snapshot } from "./layout.mjs";
import { controls, localPoint } from "./touch.mjs";

const codes = {
    KeyA: 0, KeyS: 1, KeyD: 2, KeyF: 3, KeyQ: 12, KeyW: 13, KeyE: 14, KeyP: 35, KeyR: 15,
    Enter: 36, Backspace: 51, Space: 49, Escape: 53, ShiftLeft: 56, ShiftRight: 60,
    ArrowLeft: 123, ArrowRight: 124, ArrowDown: 125, ArrowUp: 126,
};

// What still belongs to the game while somebody writes in a text field.
const beside = ["Enter", "Escape", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"];

// `touch` says whether there are controls on the glass, and `layout` which. See `controls`. With `anyFinger` a tap counts
// even while another finger rests on the glass.
export function input(surface, memory, sound, signal, touch, layout, motors) {
    const portrait = matchMedia("(orientation: portrait)");
    const view = surface.parentElement;
    const pads = controllers(Pad, Snapshot, motors);
    const panel = touch ? controls(sound, signal, layout) : null;
    let keys = 0n, pressed = 0n, commanded = 0n;
    let x = 0, y = 0, downX = 0, downY = 0, wheel = 0;
    let inside = false, moved = false, clicked = false, down = false;
    let pointerId, pendingFullscreen = false, drag;
    // Reloading during play returns to the title but keeps the same history entry.
    let active = touch && !!history.state?.playing;
    function page(height, canGoBack) {
        const value = height + "px";
        const changed = surface.style.minHeight !== value;
        if (changed) {
            // A tap on scrollable paper only counts on release, on that same page.
            drag = undefined;
            surface.style.minHeight = value;
            view.scrollTop = 0;
        }
        // Keep one same-document entry while playing. Back at the title leaves the site.
        if (active !== canGoBack) {
            active = canGoBack;
            if (active && !history.state?.playing) history.pushState({playing: true}, "");
            if (!active && history.state?.playing) history.back();
        }
        return changed;
    }

    window.addEventListener("keydown", event => {
        if (!event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) sound();
        if (event.altKey || !(event.code in codes)) return;
        const isWriting = event.target instanceof HTMLInputElement;
        if (isWriting && (event.isComposing || !beside.includes(event.code))) return;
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
        pointerId = drag = undefined;
        pendingFullscreen = false;
        wheel = 0;
        panel?.clear();
    }
    window.addEventListener("blur", clear, {signal});
    if (touch) {
        window.addEventListener("popstate", event => {
            // Forward can restore the play entry while the game is still at the title.
            const playing = !!event.state?.playing;
            if (active && !playing) pressed |= 1n << BigInt(codes.Escape);
            active = playing;
        }, {signal});
        document.addEventListener("fullscreenchange", () => {
            const orientation = screen.orientation;
            if (document.fullscreenElement) {
                orientation?.lock?.("landscape").catch(() => {});
            } else {
                if (document.body.classList.contains("playing-touch")) pressed |= 1n << BigInt(codes.Escape);
                orientation?.unlock?.();
            }
        }, {signal});
        for (const name of ["contextmenu", "gesturestart", "gesturechange", "touchmove"]) {
            document.addEventListener(name, event => event.preventDefault(), {signal, passive: false});
        }
    }

    function point(event) {
        const rect = surface.getBoundingClientRect();
        if (touch) {
            [x, y] = localPoint(rect, event.clientX, event.clientY, portrait.matches);
        } else {
            x = (event.clientX - rect.left) * surface.width / rect.width;
            y = (event.clientY - rect.top) * surface.height / rect.height;
        }
        inside = true;
    }
    surface.addEventListener("pointermove", e => {
        if (!e.isPrimary) return;
        if (drag && pointerId === e.pointerId) {
            const dy = (portrait.matches ? -e.clientX : e.clientY) - drag.start;
            drag.scrolling ||= Math.abs(dy) > 6;
            if (drag.scrolling) view.scrollTop = drag.top - dy;
            return;
        }
        point(e);
        moved = moved || e.pointerType === "touch" || !!(e.movementX || e.movementY);
    }, {signal});
    surface.addEventListener("pointerleave", () => { inside = false; }, {signal});
    surface.addEventListener("pointerdown", e => {
        if (e.button !== 0 || !(e.isPrimary || layout?.anyFinger)) return;
        point(e);
        if (e.pointerType !== "touch") sound();
        pointerId = e.pointerId;
        if (e.pointerType === "touch") surface.setPointerCapture(pointerId);
        if (touch && e.pointerType === "touch" && surface.clientHeight > view.clientHeight) {
            drag = {x, y, start: portrait.matches ? -e.clientX : e.clientY, top: view.scrollTop, scrolling: false};
            return;
        }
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
            if (drag && !drag.scrolling && event.type === "pointerup") {
                point(event);
                downX = drag.x;
                downY = drag.y;
                clicked = true;
            }
            drag = undefined;
            if (event.type === "pointercancel") clicked = false;
            down = false;
            pointerId = undefined;
            pendingFullscreen = false;
        }
    }
    window.addEventListener("pointerup", release, {signal});
    window.addEventListener("pointercancel", release, {signal});
    surface.addEventListener("wheel", e => {
        e.preventDefault();
        wheel += e.deltaY / (e.deltaMode === 0 ? 80 : 1);
    }, {signal, passive: false});

    function poll(at, canPoint = true) {
        // While a page is waiting for its pictures, the new hit targets are invisible.
        if (!canPoint) {
            drag = undefined;
            down = clicked = moved = false;
            wheel = 0;
        }
        const data = new DataView(memory(), at, Snapshot.bytes);
        panel?.sync();
        pads.poll(data, document.hasFocus(), panel?.fingers);
        const held = keys | pressed;
        data.setBigUint64(Snapshot.keys, BigInt.asUintN(64, held), true);
        data.setBigUint64(Snapshot.keys + 8, held >> 64n, true);
        data.setBigUint64(Snapshot.commanded, commanded, true);
        data.setUint32(Snapshot.width, touch ? surface.clientWidth : surface.width, true);
        data.setUint32(Snapshot.height, touch ? surface.clientHeight : surface.height, true);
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
        // Loading notices and the retry link are siblings of the canvas.
        const target = document.documentElement;
        const action = document.fullscreenElement ? document.exitFullscreen()
            : target.requestFullscreen?.(touch ? {navigationUI: "hide"} : undefined);
        const note = document.querySelector(touch ? "#fullscreen" : "#fullscreen[data-desktop]");
        if (!note) action?.catch(error => console.warn(error.message));
        else if (action) action.catch(() => explainFullscreen(note));
        else explainFullscreen(note);
    }
    function explainFullscreen(note) {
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
        if (surface.style.cursor !== cursor) surface.style.cursor = cursor;
    }
    return {poll, pointer, fullscreen, clear, page, panel, symbol: pads.symbol};
}
