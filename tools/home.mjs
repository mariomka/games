// Fills the home page with its games, in every language.
import { readFileSync } from "node:fs";
import { escapeHTML, share } from "../engine/web/tools/share.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const json = value => JSON.stringify(value).replaceAll("<", "\\u003c");

// Every language must have the same texts as the first one, and none may be empty.
function checkTexts(owner, texts, tags) {
    const same = (what, found, expected) => {
        const missing = expected.filter(name => !found.includes(name));
        const extra = found.filter(name => !expected.includes(name));
        if (missing.length > 0) throw Error(`${what} lacks ${missing}`);
        if (extra.length > 0) throw Error(`${what} has ${extra}, unknown to the rest`);
    };
    same(owner, Object.keys(texts ?? {}), tags);
    const names = Object.keys(texts[tags[0]]);
    for (const tag of tags) {
        const said = Object.keys(texts[tag]).filter(name => texts[tag][name]?.trim());
        same(`${owner} in "${tag}"`, said, names);
    }
}

function fill(template, values, say) {
    return template.replace(/{{(\w+)}}/g, (_, name) => Object.hasOwn(values, name) ? values[name] : say(name));
}

export function home(languages, games, {font, url, image, picture}) {
    const tags = Object.keys(languages);
    if (!tags.includes("en")) throw Error("The home page falls back to English");
    checkTexts("The home page", languages, tags);
    for (const game of games) checkTexts(game.folder, game.texts, tags);

    const text = (texts, tag, name) => {
        if (!Object.hasOwn(texts[tag], name)) throw Error("No text for " + name);
        return escapeHTML(texts[tag][name]);
    };
    const inAll = texts => name =>
        tags.map(tag => `<span class="say" lang="${tag}">${text(texts, tag, name)}</span>`).join("");

    const [head, body] = read("./home.html").split("<body>");
    const others = tags.map(tag => `html[lang="${tag}"] .say:not([lang="${tag}"])`).join(", ");
    const current = tags.map(tag => `html[lang="${tag}"] button[lang="${tag}"]`).join(", ");
    const spoken = Object.fromEntries(tags.map(tag =>
        [tag, {title: languages[tag].title, description: languages[tag].description}]));
    const saves = games.map(game => game.save).filter(Boolean);
    const script = read("../engine/web/language.js") + read("./home-language.js").replace("LANGUAGES", () => json(spoken)).replace("SAVES", () => json(saves));
    const buttons = tags.map(tag => `<button type="button" lang="${tag}">${text(languages, tag, "name")}</button>`).join("");

    const cards = body.replace(/<!-- game -->([\s\S]*?)<!-- end -->/, (_, card) => games.map(game =>
        fill(card, {href: escapeHTML(game.href), cover: escapeHTML(game.cover)},
            name => inAll(Object.hasOwn(game.texts[tags[0]], name) ? game.texts : languages)(name))).join(""));
    const {title, description} = languages[tags[0]];
    const links = share({name: title, description, url, image, picture});
    return fill(head, {tag: tags[0], font, share: links, others, current, script}, name => text(languages, tags[0], name))
        + "<body>" + fill(cards, {buttons}, inAll(languages));
}
