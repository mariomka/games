import assert from "node:assert/strict";
import { controllers } from "../controllers.mjs";
import { haptics } from "../haptics.mjs";
import { structs } from "../tools/layout.mjs";

const {Pad, Snapshot, Pulse} = structs;
const data = new DataView(new ArrayBuffer(Snapshot.bytes));
const pattern = new DataView(new ArrayBuffer(2 * Pulse.bytes));
function beat(i, delay, duration, low, high) {
    const at = i * Pulse.bytes;
    pattern.setUint32(at + Pulse.at, delay, true);
    pattern.setUint32(at + Pulse.duration, duration, true);
    pattern.setFloat32(at + Pulse.low, low, true);
    pattern.setFloat32(at + Pulse.high, high, true);
}
function pad(index, vibrationActuator, id = "Xbox") {
    return {index, id, connected: true, mapping: "standard", axes: [0, 0],
        buttons: Array.from({length: 17}, () => ({pressed: false})), vibrationActuator};
}
let now = 0, devices = [], focused = true;
const timers = new Map(), log = [];
const next = delay => {
    now += delay;
    for (const [run, when] of timers) {
        if (when > now) continue;
        timers.delete(run);
        run();
    }
};
const saved = {setTimeout, clearTimeout, performance};
const lifetime = new AbortController();
const output = name => ({
    effects: ["dual-rumble"],
    playEffect(kind, params) { log.push([name, kind, params]); return Promise.resolve("complete"); },
    reset() { log.push([name, "stop"]); return Promise.resolve("complete"); },
});
const id = n => data.getBigUint64(Snapshot.pads + n * Pad.bytes + Pad.id, true);
const capable = n => data.getUint32(Snapshot.pads + n * Pad.bytes + Pad.can_vibrate, true);

try {
    globalThis.document = Object.assign(new EventTarget(), {hidden: false, hasFocus: () => focused});
    globalThis.window = new EventTarget();
    globalThis.setTimeout = (run, delay) => { timers.set(run, now + delay); return run; };
    globalThis.clearTimeout = run => timers.delete(run);
    globalThis.performance = {now: () => now};
    Object.defineProperty(navigator, "getGamepads", {configurable: true, value: () => devices});
    const motors = haptics(Pulse, () => pattern.buffer, lifetime.signal);
    const polling = controllers(Pad, Snapshot, motors);
    const poll = () => polling.poll(data, focused);
    const first = pad(1, output("first")), second = pad(3, output("second"));
    devices = [null, first, null, second];
    poll();
    assert.deepEqual([capable(0), capable(1)], [1, 1]);
    const one = id(0), two = id(1);
    beat(0, 0, 26, 0.5, 0.25);
    beat(1, 50, 44, 0.75, 0.125);
    const play = which => motors.vibrate(which, 0, 2);
    play(two);
    assert.deepEqual(log.pop(), ["second", "dual-rumble", {duration: 26, strongMagnitude: 0.5, weakMagnitude: 0.25}]);
    // The slot moves and the caller reuses its memory. The tail still belongs to the second device.
    devices[1] = null;
    poll();
    assert.equal(id(0), two);
    beat(1, 20, 40, 0.2, 0);
    next(50);
    assert.deepEqual(log.pop(), ["second", "dual-rumble", {duration: 44, strongMagnitude: 0.75, weakMagnitude: 0.125}]);
    next(50);
    play(one);
    assert.equal(log.length, 0);
    devices[1] = first;
    poll();
    assert.equal(id(0), one);

    for (const interrupt of ["pause", "blur", "hidden", "event", "poll", "pagehide"]) {
        play(one);
        assert.equal(log.pop()[0], "first");
        if (interrupt === "pause") motors.vibrate(one, 0, 0);
        if (interrupt === "blur") { focused = false; window.dispatchEvent(new Event("blur")); }
        if (interrupt === "hidden") { document.hidden = true; document.dispatchEvent(new Event("visibilitychange")); }
        if (interrupt === "pagehide") window.dispatchEvent(new Event("pagehide"));
        if (interrupt === "event") window.dispatchEvent(Object.assign(new Event("gamepaddisconnected"), {gamepad: first}));
        if (interrupt === "poll") { devices[1] = null; poll(); }
        assert.deepEqual(log.pop(), ["first", "stop"], interrupt);
        if (!focused || document.hidden) { poll(); assert.equal(capable(0), 0); play(one); }
        focused = true;
        document.hidden = false;
        devices[1] = first;
        poll();
        next(200);
        assert.deepEqual(log, [], interrupt + " left a second strike");
    }
    play(two);
    next(300);
    assert.equal(log.length, 1, "late timer replayed a missed strike");
    log.length = 0;

    const pulse = {pulse: (strength, duration) => { log.push([strength, duration]); return Promise.resolve(true); }};
    const denied = {...output("denied"), effects: ["trigger-rumble"]};
    devices = [pad(0), pad(1, denied), pad(2, output("half"), "Joy-Con (STANDARD GAMEPAD Vendor: 057e Product: 2006)"),
        {...pad(3), hapticActuators: [pulse]}];
    poll();
    assert.deepEqual([0, 1, 2, 3].map(capable), [0, 0, 0, 1]);
    for (let n = 0; n < 4; n++) play(id(n));
    assert.deepEqual(log.pop(), [0.5, 26]);
    motors.vibrate(id(3), 0, 0);
    assert.deepEqual(log.pop(), [0, 0]);
    assert.deepEqual(log, []);

    const deniedPad = pad(0);
    Object.defineProperty(deniedPad, "vibrationActuator", {get() { throw Error("denied"); }});
    devices = [deniedPad, pad(1, {playEffect() { throw Error("unplugged"); }, reset() { throw Error("gone"); }}),
        pad(2, {playEffect: () => Promise.reject(Error("denied")), reset: () => Promise.reject(Error("gone"))})];
    poll();
    assert.equal(capable(0), 0);
    for (let n = 0; n < 3; n++) play(id(n));
    await Promise.resolve();
    assert.equal(timers.size, 0);
    devices = [null, first];
    poll();
    play(id(0));
    lifetime.abort();
    assert.deepEqual(log.pop(), ["first", "stop"]);
    assert.equal(timers.size, 0);
} finally {
    lifetime.abort();
    Object.assign(globalThis, saved);
    delete navigator.getGamepads;
    delete globalThis.document;
    delete globalThis.window;
}
console.log("Controller effects, focus, cancellation, sparse slots, missing actuators and rejected calls passed");
