import { icons } from "./touch-icons.mjs";

// Bits of engine.input.Pad, including both stick clicks.
const bits = {jump: 1, brace: 2, greet: 4, reel: 8, pause: 32, call: 64, swap: 128};
const actions = ["move", ...Object.keys(bits)];

// Invert the quarter turn applied when the browser stays in portrait.
export function localPoint(rect, x, y, turned) {
    return turned ? [y - rect.top, rect.right - x] : [x - rect.left, y - rect.top];
}

export class Fingers {
    id = 4n << 56n;
    contacts = new Map();
    x = 0;
    y = 0;
    pressed = 0;

    start(id, action) {
        if (action === "move") {
            for (const finger of this.contacts.values()) if (finger.action === "move") return false;
        }
        const mask = bits[action] ?? 0;
        this.contacts.set(id, {action, mask, pending: mask});
        return true;
    }
    move(id, x, y, over) {
        const finger = this.contacts.get(id);
        if (finger?.action === "move") {
            this.x = Math.max(-1, Math.min(1, x));
            this.y = Math.max(-1, Math.min(1, y));
        } else if (finger?.action === "brace") {
            // With just two thumbs, slide off the anchor to jump or reel while staying planted.
            const also = over === "jump" || over === "reel" ? bits[over] : 0;
            finger.mask = bits.brace | also;
            finger.pending |= also;
        }
    }
    end(id, cancelled = false) {
        const finger = this.contacts.get(id);
        if (!finger) return;
        if (finger.action === "move") this.x = this.y = 0;
        if (!cancelled) this.pressed |= finger.pending;
        this.contacts.delete(id);
    }
    get held() {
        let mask = 0;
        for (const finger of this.contacts.values()) mask |= finger.mask;
        return mask;
    }
    read() {
        // A whole tap can fall between animation callbacks.
        let buttons = this.pressed;
        for (const finger of this.contacts.values()) {
            buttons |= finger.mask | finger.pending;
            finger.pending = 0;
        }
        this.pressed = 0;
        return buttons;
    }
    clear() {
        this.contacts.clear();
        this.x = this.y = this.pressed = 0;
    }
}

// Which of them show in each mode that the game may ask for. 0 hides them all.
const usual = [[], actions.filter(action => action !== "call" && action !== "swap"), actions, ["pause"]];

export function controls(sound, signal, {modes = usual, drawings = icons} = {}) {
    const fingers = new Fingers();
    const panel = document.createElement("div");
    panel.id = "touch";
    panel.hidden = true;
    const buttons = {};
    for (const action of actions.filter(action => modes.some(shown => shown.includes(action)))) {
        const button = document.createElement("button");
        button.dataset.action = action;
        button.tabIndex = -1;
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        icon.setAttribute("viewBox", "0 0 24 24");
        const path = document.createElementNS(icon.namespaceURI, "path");
        path.setAttribute("d", drawings[action]);
        icon.append(path);
        button.append(icon);
        buttons[action] = button;
        panel.append(button);
    }
    document.body.append(panel);
    signal.addEventListener("abort", () => { show(0); panel.remove(); }, {once: true});

    const knob = buttons.move.firstChild;
    let mode = 0, stick;
    function paint() {
        const held = fingers.held;
        for (const action in bits) buttons[action]?.classList.toggle("held", !!(held & bits[action]));
        const length = Math.max(1, Math.hypot(fingers.x, fingers.y));
        knob.style.transform = "translate(" + fingers.x * 56 / length + "%," + -fingers.y * 56 / length + "%)";
    }
    function clear() {
        fingers.clear();
        paint();
    }
    function show(next) {
        if (next === mode) return false;
        clear();
        mode = next;
        panel.hidden = !mode;
        for (const action in buttons) buttons[action].hidden = !modes[mode].includes(action);
        document.body.classList.toggle("playing-touch", !!mode);
        return true;
    }
    function move(event) {
        const id = event.pointerId;
        const action = fingers.contacts.get(id)?.action;
        if (!action) return;
        if (action === "move") {
            const [x, y] = localPoint(stick.rect, event.clientX, event.clientY, stick.turned);
            fingers.move(id, (x - stick.mid) / stick.r, (stick.mid - y) / stick.r);
        } else if (action === "brace") {
            const over = document.elementFromPoint(event.clientX, event.clientY)?.dataset.action;
            fingers.move(id, 0, 0, over);
        }
        paint();
    }
    function end(event) {
        if (!fingers.contacts.has(event.pointerId)) return;
        fingers.end(event.pointerId, event.type !== "pointerup");
        paint();
    }
    panel.addEventListener("pointerdown", event => {
        const button = event.target.closest("button");
        if (!button || event.button !== 0) return;
        event.preventDefault();
        if (event.pointerType !== "touch") sound();
        const action = button.dataset.action;
        if (!fingers.start(event.pointerId, action)) return;
        button.setPointerCapture(event.pointerId);
        if (action === "move") {
            const rect = button.getBoundingClientRect();
            stick = {rect, turned: matchMedia("(orientation: portrait)").matches,
                mid: rect.width / 2, r: Math.round(rect.width * 0.32)};
        }
        move(event);
    }, {signal});
    panel.addEventListener("pointermove", move, {signal});
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) panel.addEventListener(name, end, {signal});
    return {fingers, show, clear};
}
