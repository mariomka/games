// What the page around the game says. The build puts this and the texts of `languages/` inside
// index.html, after the rule of `engine/web/language.js`, so the page is in the player's language
// before anything else arrives. With the first frame the game takes over.
const page = (all => {
    const get = selector => document.querySelector(selector);
    const find = tag => all.find(say => say.tag === tag);

    const choice = siteLanguage(all.map(say => say.tag), ["correo-del-cielo.v1"]);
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
    speak(choice.pick());
    // Going forward again can bring the game as it was left, before a choice on the list of games.
    addEventListener("pageshow", event => {
        if (event.persisted && choice.pick() !== say.tag) location.reload();
    });
    return {speak, choice, get say() { return say; }};
})(TEXTS);
