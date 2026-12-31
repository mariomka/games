// The same ids as the input poll. A single physical actuator can never belong to two sideways players.
function actuator(pad) {
    if (/Joy[ -]?Con|Vendor: 057e Product: 200[67]/i.test(pad.id)) return;
    try {
        const motor = pad.vibrationActuator ?? pad.hapticActuators?.[0];
        if (!motor) return;
        const dual = typeof motor.playEffect === "function" && (!motor.effects || motor.effects.includes("dual-rumble"));
        if (dual || typeof motor.pulse === "function") return {pad, motor, dual};
    } catch {
        // A browser may deny access to the actuator while still allowing input.
    }
}

export function haptics(Pulse, memory, signal) {
    const devices = new Map(), playing = new Map();
    const focused = () => !document.hidden && document.hasFocus() && !signal.aborted;

    function stop(id) {
        const job = playing.get(id);
        if (!job) return;
        playing.delete(id);
        for (const timer of job.timers) clearTimeout(timer);
        const {motor, dual} = job.device;
        try {
            const reset = typeof motor.reset === "function" ? motor.reset()
                : dual ? motor.playEffect("dual-rumble", {duration: 0, strongMagnitude: 0, weakMagnitude: 0})
                : motor.pulse(0, 0);
            Promise.resolve(reset).catch(() => {});
        } catch {
            // An unplugged controller may no longer accept a reset.
        }
    }

    function silence() {
        for (const id of playing.keys()) stop(id);
        devices.clear();
    }
    window.addEventListener("blur", silence, {signal});
    window.addEventListener("pagehide", silence, {signal});
    document.addEventListener("visibilitychange", () => { if (document.hidden) silence(); }, {signal});
    window.addEventListener("gamepaddisconnected", event => {
        for (const [id, device] of devices) {
            if (device.pad.index !== event.gamepad.index) continue;
            stop(id);
            devices.delete(id);
        }
    }, {signal});
    signal.addEventListener("abort", silence, {once: true});

    function begin() { devices.clear(); }
    function connect(id, pad) {
        if (!focused()) return false;
        const device = actuator(pad);
        if (device) devices.set(id, device);
        return !!device;
    }
    function end() {
        for (const id of playing.keys()) if (!devices.has(id)) stop(id);
    }

    function vibrate(id, at, count) {
        stop(id);
        const device = devices.get(id);
        if (!count || !device || !focused()) return;
        const job = {device, timers: []};
        playing.set(id, job);
        const started = performance.now();
        // Copy values now. The array belongs to Blood only for the duration of this call.
        const data = new DataView(memory(), at, count * Pulse.bytes);
        let last = 0;
        for (let i = 0; i < count; i++) {
            const p = i * Pulse.bytes;
            const delay = data.getUint32(p + Pulse.at, true);
            const duration = data.getUint32(p + Pulse.duration, true);
            const strongMagnitude = data.getFloat32(p + Pulse.low, true);
            const weakMagnitude = data.getFloat32(p + Pulse.high, true);
            last = Math.max(last, delay + duration);
            function strike() {
                if (playing.get(id) !== job) return;
                const current = devices.get(id);
                if (!focused() || !current?.pad.connected) return stop(id);
                // A late browser timer must not replay a missed blow.
                const left = Math.min(duration, Math.ceil(started + delay + duration - performance.now()));
                if (left <= 0) return;
                const {motor, dual} = current;
                try {
                    const result = dual ? motor.playEffect("dual-rumble", {duration: left, strongMagnitude, weakMagnitude})
                        : motor.pulse(Math.max(strongMagnitude, weakMagnitude), left);
                    Promise.resolve(result).catch(() => { if (playing.get(id) === job) stop(id); });
                } catch {
                    stop(id);
                }
            }
            if (delay) job.timers.push(setTimeout(strike, delay));
            else strike();
            if (playing.get(id) !== job) return;
        }
        job.timers.push(setTimeout(() => { if (playing.get(id) === job) playing.delete(id); }, last + 1));
    }
    return {begin, connect, end, vibrate};
}
