// The page around the game in the language of whoever reads it, by the rule of `engine/web/language.js`. The build puts this
// and `texts.mjs` inside index.html. The game itself has no words.
const page = (all => {
    const get = selector => document.querySelector(selector);
    const choice = siteLanguage(all.map(say => say.tag), []);
    const say = all.find(say => say.tag === choice.pick());
    document.documentElement.lang = say.tag;
    document.title = say.title;
    get('meta[name="description"]').content = say.description;
    get("canvas").setAttribute("aria-label", say.canvas);
    get("progress").setAttribute("aria-label", say.opening);
    get("p").dataset.failed = say.not_loaded;
    get("main a").textContent = say.retry;
    get("#fullscreen").textContent = say.no_full_screen;
    // Going forward again can bring the game as it was left, before a choice on the list of games.
    addEventListener("pageshow", event => {
        if (event.persisted && choice.pick() !== say.tag) location.reload();
    });
    return {say};
})(TEXTS);
