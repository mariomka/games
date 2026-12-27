// The entry module can stall before the game's own loading checks exist.
function offerRetry() {
    const link = document.querySelector("a");
    link.hidden = false;
    link.focus();
}
let waitedForEntry = 0, lastEntryFrame, entryPending = true;
function waitForEntry(now) {
    if (!entryPending) return;
    if (!document.hidden && lastEntryFrame !== undefined) waitedForEntry += Math.min(100, now - lastEntryFrame);
    lastEntryFrame = now;
    if (waitedForEntry < 25000) requestAnimationFrame(waitForEntry);
    else offerRetry();
}
document.addEventListener("DOMContentLoaded", () => { entryPending = false; }, {once: true});
requestAnimationFrame(waitForEntry);

// A cached index can outlive its release directory on a static host. Retry once.
window.addEventListener("error", event => {
    if (!(event.target instanceof HTMLScriptElement)) return;
    const url = new URL(location.href);
    if (!url.searchParams.has("refresh")) {
        url.searchParams.set("refresh", Date.now());
        location.replace(url);
        return;
    }
    document.querySelector("p").textContent = "No se ha podido cargar el juego. Comprueba la conexión e inténtalo de nuevo.";
    document.querySelector("progress").hidden = true;
    offerRetry();
}, true);
