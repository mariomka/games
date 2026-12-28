// What the page around the game says. The build puts this and the texts of `languages/` inside
// index.html, so the page is in the player's language before anything else arrives.
const page = (all => {
    const get = selector => document.querySelector(selector);
    const find = tag => all.find(say => say.tag === tag);

    // The game reads the same line of its first record. See `save.blood`.
    function chosen() {
        try {
            const [record] = JSON.parse(localStorage.getItem("correo-del-cielo.v1"));
            return find(record.match(/^language (\S+)$/m)?.[1]);
        } catch {}
    }
    // The rule of `sky_post.languages.preferred`, which takes over with the first frame.
    function preferred(tags) {
        for (const tag of tags) {
            const say = find(tag.toLowerCase().split(/[-_]/)[0]);
            if (say) return say;
        }
        return find("en");
    }

    let say;
    function speak(tag) {
        say = find(tag);
        document.documentElement.lang = say.tag;
        document.title = say.title;
        get('meta[name="description"]').content = say.description;
        get("canvas").setAttribute("aria-label", say.canvas);
        const logo = get("main img"), painting = logo.getAttribute("src").replace(/[\w-]+(?=\.webp$)/, say.logo);
        if (logo.getAttribute("src") !== painting) logo.src = painting;
        logo.alt = say.name;
        get("progress").setAttribute("aria-label", say.paintings);
        get("p").textContent = say.preparing;
        get("p").dataset.failed = say.not_loaded;
        get("main a").textContent = say.retry;
        get("#wait").textContent = say.next_map;
        get("#fullscreen").textContent = say.no_full_screen;
        for (const button of document.querySelectorAll("#touch button")) {
            button.setAttribute("aria-label", say["buttons." + button.dataset.action]);
        }
    }
    speak((chosen() ?? preferred(navigator.languages ?? [])).tag);
    return {speak, get say() { return say; }};
})(TEXTS);
