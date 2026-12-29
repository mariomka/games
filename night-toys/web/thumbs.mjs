import { localPoint } from "./touch.mjs";

const SAVE = "juguetes-de-noche.hand";
// The corner of a side where a thumb is for the stick, as parts of the picture.
const WIDE = 0.35, HIGH = 0.5;
// In CSS pixels: how near the edge the stick can go and still be pushed outwards, how far a thumb drags on the side of the
// star before the stick comes to it, and how still a tap is.
const ROOM = 46, DRAG = 40, STILL = 10;
const TAP_MS = 250;

// The stick comes to the thumb, on whichever side that is, and the star takes the other one. `keys` is what `input` returns.
export function thumbs(keys, signal) {
    const {fingers} = keys.panel;
    const stick = document.querySelector("#touch [data-action=move]");
    const panel = stick.parentElement;
    const portrait = matchMedia("(orientation: portrait)");
    const starts = new Map();
    let isRight = false, isAway = false;
    try { isRight = localStorage.getItem(SAVE) === "right"; } catch { /* It starts on the left. */ }
    const settle = () => document.body.classList.toggle("stick-right", isRight);
    settle();

    const isShown = () => !panel.hidden && !stick.hidden;
    const isHeld = () => [...fingers.contacts.values()].some(finger => finger.action === "move");
    const place = event => localPoint(panel.getBoundingClientRect(), event.clientX, event.clientY, portrait.matches);
    // The controls take it from here as if the finger had come down on the stick.
    function grab(event, x, y) {
        const half = stick.offsetWidth / 2;
        const within = (at, length) => Math.max(ROOM, Math.min(length - ROOM, at));
        Object.assign(stick.style, {left: within(x, panel.offsetWidth) - half + "px", top: within(y, panel.offsetHeight) - half + "px", right: "auto", bottom: "auto"});
        isAway = true;
        const {pointerId, pointerType, clientX, clientY} = event;
        stick.dispatchEvent(new PointerEvent("pointerdown", {pointerId, pointerType, clientX, clientY, bubbles: true, cancelable: true}));
    }
    function down(event) {
        if (!event.isTrusted || event.pointerType !== "touch" || !isShown() || isHeld()) return;
        const [x, y] = place(event);
        const across = x / panel.offsetWidth;
        const isLow = y > panel.offsetHeight * (1 - HIGH);
        const isOnStick = stick.contains(event.target);
        const isBySide = isLow && (isRight ? across > 1 - WIDE : across < WIDE);
        const isByStar = isLow && (isRight ? across < WIDE : across > 1 - WIDE);
        if (isOnStick || isBySide) {
            event.stopPropagation();
            event.preventDefault();
            starts.set(event.pointerId, {x, y, since: event.timeStamp, isTap: !isOnStick});
            grab(event, x, y);
        } else if (isByStar) {
            starts.set(event.pointerId, {x, y, since: event.timeStamp, isStar: true});
        }
    }
    function move(event) {
        const start = starts.get(event.pointerId);
        if (!start) return;
        const [x, y] = place(event);
        const far = Math.hypot(x - start.x, y - start.y);
        if (far > STILL) start.isTap = false;
        const isOther = start.isStar && far > DRAG && isShown() && !isHeld();
        if (!isOther) return;
        start.isStar = false;
        fingers.end(event.pointerId, true);
        isRight = !isRight;
        settle();
        try { localStorage.setItem(SAVE, isRight ? "right" : "left"); } catch { /* Until the page closes. */ }
        grab(event, start.x, start.y);
    }
    function up(event) {
        const start = starts.get(event.pointerId);
        starts.delete(event.pointerId);
        const isTap = start?.isTap && event.type === "pointerup" && event.timeStamp - start.since < TAP_MS && isShown();
        if (!isTap) return;
        // Whoever taps the picture there wants the star.
        fingers.end(event.pointerId, true);
        fingers.start(event.pointerId, "jump");
        fingers.end(event.pointerId);
    }
    // The star lets go of a finger that has gone over to the stick, and that does not end it.
    function lost(event) {
        if (event.target !== stick && fingers.contacts.get(event.pointerId)?.action === "move") event.stopPropagation();
    }
    const early = {capture: true, signal};
    window.addEventListener("pointerdown", down, early);
    window.addEventListener("pointermove", move, early);
    window.addEventListener("pointerup", up, early);
    window.addEventListener("pointercancel", up, early);
    window.addEventListener("lostpointercapture", lost, early);

    return {
        // Once a frame. Without a thumb the stick rests in its corner.
        tend() {
            if (!isAway || isHeld()) return;
            isAway = false;
            stick.removeAttribute("style");
        },
    };
}
