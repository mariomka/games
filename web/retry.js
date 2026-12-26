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
    document.querySelector("a").hidden = false;
}, true);
