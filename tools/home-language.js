// The build puts this in the head of the home page, so the language is known before the first paint.
// Every text is in the page in all languages and the style shows those of `<html lang>`.
{
    const languages = LANGUAGES, saves = SAVES, key = "games.language";
    const supported = tag => Object.hasOwn(languages, tag) ? tag : undefined;

    function read(name) {
        try {
            return JSON.parse(localStorage.getItem(name));
        } catch {}
    }
    // The language picked in a game: a line of the first record of its save.
    function played() {
        for (const save of saves) {
            const record = read(save)?.[0];
            const tag = typeof record === "string" && supported(record.match(/^language (\S+)$/m)?.[1]);
            if (tag) return tag;
        }
    }
    // The same rule as the games.
    function preferred() {
        for (const tag of navigator.languages ?? []) {
            const found = supported(tag.toLowerCase().split(/[-_]/)[0]);
            if (found) return found;
        }
        return "en";
    }
    // The latest choice wins: one made here lasts until a game gets a different one.
    function pick() {
        const here = read(key), game = played();
        const isLatest = !game || game === here?.game;
        return isLatest && supported(here?.tag) || game || preferred();
    }

    function speak(tag) {
        document.documentElement.lang = tag;
        document.title = languages[tag].title;
        document.querySelector('meta[name="description"]').content = languages[tag].description;
        for (const button of document.querySelectorAll("button")) {
            button.setAttribute("aria-pressed", button.lang === tag);
        }
    }

    speak(pick());
    addEventListener("DOMContentLoaded", () => {
        speak(pick());
        for (const button of document.querySelectorAll("button")) {
            button.addEventListener("click", () => {
                speak(button.lang);
                try {
                    localStorage.setItem(key, JSON.stringify({tag: button.lang, game: played()}));
                } catch {}
            });
        }
    });
    // Going back from a game can bring this page as it was left.
    addEventListener("pageshow", event => {
        if (event.persisted) speak(pick());
    });
}
