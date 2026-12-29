// Runs the game of `game.mjs` in the page around it, and tells the player when it cannot go on.
// `page`, from the script of each game in its index.html, has the texts. Hints of errors are names of
// texts. An index.html has a canvas, and a `main` that covers it with a `p`, a `progress` and an `a`.
const canvas = document.querySelector("canvas");
const cover = document.querySelector("main");
const status = document.querySelector("p");
const bar = document.querySelector("progress");
const retry = document.querySelector("a");
retry.hidden = true;
// Seconds of animation frames, so a hidden tab never counts. A GPU that does not finish two frames
// gets replaced. If nothing at all moves on for longer, whatever the reason, the player has to know.
const GPU_SECONDS = 5, STILL_SECONDS = 25, NOTICE_SECONDS = 1.5;
let running = true, last, playing = false, game, isOpen = false;
let loading = false, still = 0, waited = 0, fence = {pending: 0, seconds: 0};
const notice = document.querySelector("#wait");
const lifetime = new AbortController();
const unsupported = !isSecureContext ? "needs_https"
    : !navigator.gpu ? "needs_webgpu" : "";

function failed(error) {
    if (!running) return;
    console.error(error);
    running = false;
    const saved = isOpen && game.isSaved;
    lifetime.abort();
    document.body.classList.remove("playing-touch");
    cover.hidden = false;
    notice.hidden = true;
    const {say} = page;
    const hint = say[unsupported || error.hint || "check_connection"];
    status.textContent = !isOpen ? say.not_opened.replace("{hint}", hint) : saved ? say.stopped_but_saved : say.stopped;
    bar.hidden = true;
    const url = new URL(location.href);
    url.searchParams.set("refresh", Date.now());
    retry.href = url.href;
    if (isOpen) retry.textContent = say.reload;
    retry.hidden = false;
    retry.focus();
}

function progress(value) {
    if (value !== undefined) {
        bar.value = value;
        cover.style.setProperty("--progress", value);
    }
    still = 0;
}

function watch(seconds) {
    still += seconds;
    if (still > STILL_SECONDS) throw Object.assign(Error("Nothing moved for " + STILL_SECONDS + " s"),
        {hint: "too_slow"});
    if (!game) return;
    fence.seconds = fence.pending >= 2 ? fence.seconds + seconds : 0;
    if (fence.seconds > GPU_SECONDS) {
        console.warn("The GPU does not finish its frames.");
        fence = {pending: 0, seconds: 0};
        game.recover();
    }
    waited = loading || game.isWaiting ? waited + seconds : 0;
    notice.hidden = waited < NOTICE_SECONDS || game.hasMenu;
}

// `options` go to `openGame` of the game.
export async function run(options) {
    try {
        if (unsupported) throw Error(unsupported);
        let lastFrame;
        async function frame(now) {
            if (!running) return;
            requestAnimationFrame(frame);
            try {
                const passed = lastFrame === undefined ? 0 : Math.min(0.1, (now - lastFrame) / 1000);
                lastFrame = now;
                if (game ? game.blocked : document.hidden) { last = undefined; return; }
                watch(passed);
                if (!game || loading || fence.pending >= 2) return;
                const seconds = last === undefined ? 1 / 60 : (now - last) / 1000;
                last = now;
                let state = game.tick(seconds);
                if (state instanceof Promise) {
                    loading = true;
                    state = await state;
                    loading = false;
                    last = undefined;
                    fence = {pending: 0, seconds: 0};
                    if (!running) return;
                }
                still = 0;
                if (!playing && state === 1) {
                    playing = true;
                    performance.mark("game-play");
                }
                const mine = fence;
                mine.pending++;
                // A lost GPU rejects it. The next tick finds out by itself.
                game.queue.onSubmittedWorkDone().catch(() => {}).then(() => {
                    mine.pending--;
                    if (isOpen || !running) return;
                    isOpen = true;
                    cover.hidden = true;
                    performance.mark("game-picture");
                });
            } catch (error) {
                failed(error);
            }
        }
        document.addEventListener("visibilitychange", () => { last = lastFrame = undefined; });
        window.addEventListener("pagehide", event => {
            if (!event.persisted) {
                running = false;
                lifetime.abort();
            }
        });
        requestAnimationFrame(frame);
        // Watch even the first requests for the modules, fonts, Wasm and GPU.
        const [{isPhone, isHandheld}, {openGame}] = await Promise.all([import("./display.mjs"), import("./game.mjs")]);
        lifetime.signal.throwIfAborted();
        const isTouched = options.hasTablets ? isHandheld() : isPhone(navigator.maxTouchPoints, screen.width, screen.height);
        document.body.classList.toggle("phone", isTouched);
        game = await openGame(canvas, {progress, lifetime, ...options});
    } catch (error) {
        failed(error);
    }
}
