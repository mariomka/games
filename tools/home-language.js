// The build puts this in the head of the home page, after the rule of `engine/web/language.js`.
// Every text is in the page in all languages and the style shows those of `<html lang>`.
{
    const languages = LANGUAGES, choice = siteLanguage(Object.keys(languages), SAVES);

    function speak(tag) {
        document.documentElement.lang = tag;
        document.title = languages[tag].title;
        document.querySelector('meta[name="description"]').content = languages[tag].description;
        for (const button of document.querySelectorAll("button")) {
            button.setAttribute("aria-pressed", button.lang === tag);
        }
    }

    speak(choice.pick());
    addEventListener("DOMContentLoaded", () => {
        speak(choice.pick());
        for (const button of document.querySelectorAll("button")) {
            button.addEventListener("click", () => {
                choice.choose(button.lang);
                speak(button.lang);
            });
        }
    });
    // Going back from a game can bring this page as it was left.
    addEventListener("pageshow", event => {
        if (event.persisted) speak(choice.pick());
    });
}
