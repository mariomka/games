// Writes a name with whatever the browser has: a keyboard, dead keys for accents, or the letters on the
// glass of a phone. Those only come up for a real text field that somebody touches.
export function names({view, listen, rename}) {
    const field = document.querySelector("#name"), sheet = document.querySelector("#writing");
    const form = sheet.querySelector("form"), line = sheet.querySelector("input");
    let known = "", isOpen = false, isOurs = false;

    function change(input, event) {
        // Half an accent is not a letter yet.
        if (event.isComposing) return;
        isOurs = true;
        rename(input.value);
    }
    for (const name of ["input", "compositionend"]) {
        field.addEventListener(name, event => change(field, {isComposing: name === "input" && event.isComposing}), listen);
    }
    // Clicking the picture must not take the letters away from the name.
    field.addEventListener("blur", () => { if (isOpen && !sheet.open) setTimeout(focus); }, listen);
    function focus() {
        if (isOpen && !sheet.open && document.activeElement !== field) field.focus({preventScroll: true});
    }

    // A finger opens a sheet that stays upright even when the game lies on its side, like the keyboard under it.
    field.addEventListener("click", event => {
        if (!view && event.pointerType !== "touch") return;
        line.value = known;
        sheet.showModal();
        line.focus();
        line.select();
    }, listen);
    form.addEventListener("submit", event => {
        event.preventDefault();
        rename(line.value);
        sheet.close();
    }, listen);
    sheet.addEventListener("pointerdown", event => { if (event.target === sheet) sheet.close(); }, listen);
    // The game hears none of this.
    for (const name of ["keydown", "keyup"]) sheet.addEventListener(name, event => event.stopPropagation(), listen);
    listen.signal.addEventListener("abort", () => { isOpen = false; sheet.close(); field.hidden = true; }, {once: true});

    // The name on the page and where it is, or no room at all while nobody writes.
    function place(name, [x, y, wide, high]) {
        const wasOpen = isOpen;
        known = name;
        isOpen = wide > 0;
        field.hidden = !isOpen;
        if (!isOpen) {
            if (sheet.open) sheet.close();
            return;
        }
        const canvas = document.querySelector("canvas");
        const scale = view ? 1 : canvas.clientWidth / canvas.width;
        Object.assign(field.style, {left: x * scale + "px", top: y * scale + "px", width: wide * scale + "px", height: high * scale + "px"});
        if (view) return;
        if (!wasOpen) focus();
        const isChosen = !wasOpen || !isOurs && field.value !== name;
        isOurs = false;
        if (field.value !== name) field.value = name;
        // The next letter starts another name, unless this is the one being written.
        if (isChosen) field.select();
    }
    return {place};
}
