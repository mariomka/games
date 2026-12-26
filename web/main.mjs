const canvas = document.querySelector("canvas");
const cover = document.querySelector("main");
const status = document.querySelector("p");
const bar = document.querySelector("progress");
const demo = new URLSearchParams(location.search).get("demo");
const mode = demo === null ? 0 : demo === "pia" ? 2 : demo === "olmo" ? 3 : 1;
let running = true, last, pending = 0, playing = false;

function failed(error) {
    if (!running) return;
    console.error(error);
    running = false;
    cover.hidden = false;
    status.textContent = "No se pudo abrir el correo. " + error.message;
    bar.hidden = true;
    document.querySelector("a").hidden = false;
}

try {
    if (!navigator.gpu) throw Error("Abre esta página en un navegador con WebGPU en localhost o HTTPS.");
    const {openGame} = await import("./game.mjs");
    const game = await openGame(canvas, {mode, progress: value => { bar.value = value; }, failed});
    let first = true;
    let loading = false;
    async function frame(now) {
        if (!running) return;
        requestAnimationFrame(frame);
        if (loading || document.hidden || pending >= 2) return;
        const seconds = last === undefined ? 1 / 60 : (now - last) / 1000;
        last = now;
        try {
            let state = game.tick(seconds);
            if (state instanceof Promise) {
                loading = true;
                state = await state;
                loading = false;
                last = undefined;
                if (!running) return;
            }
            if (!playing && state === 1) {
                playing = true;
                performance.mark("sky-play");
            }
            const opening = first;
            first = false;
            pending++;
            game.queue.onSubmittedWorkDone().then(() => {
                pending--;
                if (opening && running) {
                    cover.hidden = true;
                    performance.mark("sky-picture");
                }
            }, failed);
        } catch (error) {
            failed(error);
        }
    }
    document.addEventListener("visibilitychange", () => { last = undefined; });
    window.addEventListener("pagehide", event => {
        if (!event.persisted) {
            running = false;
            game.close();
        }
    });
    requestAnimationFrame(frame);
} catch (error) {
    failed(error);
}
