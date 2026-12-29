// The home page in every language, with its script running in a page made of stubs.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { games, languages, previews, published } from "../games.mjs";
import { home } from "../home.mjs";

const carded = list => list.map(game => ({...game, href: game.folder + "/", cover: game.folder + "/cover.webp"}));
// The checks below hold for the whole list, whichever games are on the site today.
const cards = carded(games);
const assets = {font: "nunito.woff2", url: "https://example.org/play/", image: "https://example.org/play/share.jpg", picture: "Juegos"};
const site = home(languages, carded(published), assets);
for (const [group, description] of Object.entries(previews)) {
    assert.ok(description.trim(), "Missing image description for " + group);
    assert.ok(existsSync("tools/share/" + group + ".jpg"), "Missing home preview for " + group);
}
for (const {folder, isPublished, tests} of games) {
    assert.equal(typeof isPublished, "boolean", folder + " does not say whether it is published");
    assert.equal(site.includes(`href="${folder}/"`), isPublished, folder);
    for (const test of tests) assert.ok(existsSync(test), test);
}
const html = home(languages, cards, assets);
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const tags = Object.keys(languages);

assert.ok(!/{{|[>"]undefined/.test(html), "a placeholder was left empty");
for (const tag of tags) {
    const texts = [languages[tag].title, languages[tag].play, ...games.flatMap(game => Object.values(game.texts[tag]))];
    for (const text of texts) assert.ok(html.includes(`<span class="say" lang="${tag}">${text}</span>`), text);
    assert.ok(html.includes(`<button type="button" lang="${tag}">${languages[tag].name}</button>`));
}
assert.ok(html.startsWith('<!doctype html>\n<html lang="es">'), "the page reads well without its script");
assert.ok(html.includes("<title>Juegos</title>"));
assert.ok(html.includes('<meta property="og:title" content="Juegos">'));
assert.ok(html.includes(`<meta name="twitter:description" content="${languages.es.description}">`));
const quoted = home(languages, cards, {...assets, picture: 'Pía & Olmo en "Correo del cielo"'});
assert.ok(quoted.includes('<meta property="og:image:alt" content="Pía &amp; Olmo en &quot;Correo del cielo&quot;">'));

const without = (value, tag, name) => {
    const copy = structuredClone(value);
    if (name) delete copy[tag][name];
    else delete copy[tag];
    return copy;
};
const [game, ...rest] = cards;
const build = (words, texts = game.texts) => () => home(words, [{...game, texts}, ...rest], assets);
assert.throws(build(without(languages, "en", "play")), /"en" lacks play/);
assert.throws(build(without(languages, "es", "play")), /"en" has play/);
assert.throws(build({...languages, en: {...languages.en, play: " "}}), /"en" lacks play/);
assert.throws(build(languages, without(game.texts, "en")), /sky-post lacks en/);
assert.throws(build(languages, without(game.texts, "en", "line")), /sky-post in "en" lacks line/);
assert.throws(build({...languages, fr: languages.en}), /sky-post lacks fr/);
const untitled = without(without(languages, "es", "play"), "en", "play");
assert.throws(build(untitled), /No text for play/);

function openPage(preferred, memory = new Map()) {
    const listeners = {}, description = {};
    const buttons = tags.map(tag => ({lang: tag, setAttribute(name, value) { this[name] = value; },
        addEventListener(_, press) { this.press = press; }}));
    const document = {documentElement: {}, querySelector: () => description, querySelectorAll: () => buttons};
    const localStorage = {
        getItem: key => memory.get(key) ?? null,
        setItem: (key, value) => memory.set(key, value),
    };
    runInNewContext(script, {document, localStorage: memory === "denied" ? undefined : localStorage,
        navigator: {languages: preferred}, addEventListener: (name, listener) => { listeners[name] = listener; }});
    const beforePaint = document.documentElement.lang;
    listeners.DOMContentLoaded();
    assert.equal(document.documentElement.lang, beforePaint);
    return {
        get lang() {
            const {lang} = document.documentElement;
            assert.equal(document.title, languages[lang].title);
            assert.equal(description.content, languages[lang].description);
            assert.deepEqual(buttons.filter(button => button["aria-pressed"]).map(button => button.lang), [lang]);
            return lang;
        },
        press: tag => buttons.find(button => button.lang === tag).press(),
        goBack: () => listeners.pageshow({persisted: true}),
    };
}

const picks = [
    [["es"], "es"], [["es-MX"], "es"], [["ES_ar"], "es"], [["en-GB", "es"], "en"], [["fr", "de-DE", "es-ES", "en"], "es"],
    [["fr-FR"], "en"], [["est"], "en"], [["constructor"], "en"], [[], "en"], [undefined, "en"],
];
for (const [preferred, tag] of picks) assert.equal(openPage(preferred).lang, tag, preferred);

const [{save}] = games;
assert.ok(readFileSync("sky-post/web/game.mjs", "utf8").includes(`SAVE = "${save}"`), "the save of the game has moved");
const playIn = (memory, tag) => memory.set(save, JSON.stringify([
    "correo-del-cielo 1\nplace 4790\n" + (tag ? `language ${tag}\n` : ""), "story"]));

const memory = new Map();
playIn(memory);
assert.equal(openPage(["es"], memory).lang, "es", "no language picked in the game");
playIn(memory, "en");
const page = openPage(["es"], memory);
assert.equal(page.lang, "en", "the choice of the game goes before the browser");
page.press("es");
assert.equal(page.lang, "es");
assert.equal(openPage(["en"], memory).lang, "es", "remembered, over an older choice in the game");
playIn(memory, "es");
playIn(memory);
assert.equal(openPage(["en"], memory).lang, "es", "automatic in the game leaves the choice alone");
page.press("en");
assert.equal(openPage(["es"], memory).lang, "en");
playIn(memory, "es");
page.goBack();
assert.equal(page.lang, "es", "a newer choice in the game wins, also when going back");

for (const broken of ["", "null", "7", "{}", "[7]", '{"tag":"fr"}', '{"tag":"toString"}']) {
    assert.equal(openPage(["es"], new Map([[save, broken], ["games.language", broken]])).lang, "es", broken);
}
const denied = openPage(["es"], "denied");
denied.press("en");
assert.equal(denied.lang, "en", "the switch works without storage");
console.log("Home page:", tags.length, "languages,", published.length, "of", games.length, "games on the site");
