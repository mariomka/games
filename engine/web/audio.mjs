// The Blood mixer supplies interleaved stereo. Match the 3072-frame queue of the Mac host.
const rate = 44100, capacity = 3072;

export function audio(memory, signal) {
    let context, end = 0, suspended = false;
    function unlock() {
        if (suspended || !window.AudioContext) return;
        context ??= new AudioContext({latencyHint: "interactive"});
        if (context.state !== "running") context.resume().catch(error => console.warn(error.message));
    }
    function suspend(blocked) {
        suspended = blocked;
        if (!context) return;
        if (blocked) context.suspend().catch(error => console.warn(error.message));
        else unlock();
    }
    signal.addEventListener("abort", () => context?.close(), {once: true});

    function room() {
        // A controller player may have clicked only the loading screen, before input was ready.
        if (!context && navigator.userActivation?.hasBeenActive) unlock();
        if (context?.state !== "running") return -1n;
        const queued = Math.max(0, Math.round((end - context.currentTime) * rate));
        return BigInt(Math.max(0, capacity - queued));
    }

    function write(at, count) {
        const samples = new Float32Array(memory(), at, count);
        const buffer = context.createBuffer(2, count / 2, rate);
        const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
        for (let i = 0; i < left.length; i++) {
            left[i] = samples[2 * i];
            right[i] = samples[2 * i + 1];
        }
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        const start = Math.max(context.currentTime, end);
        source.start(start);
        end = start + buffer.duration;
    }
    return {unlock, room, write, suspend};
}
