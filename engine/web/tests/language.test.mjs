// The list of games and a game taking turns over the same storage, always in the same language.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const rule = readFileSync(new URL("../language.js", import.meta.url), "utf8");
const GAME = "a-game", LIST = "games.language", TAGS = ["es", "en"];

function visit(languages, memory) {
    const localStorage = {
        getItem: key => memory.get(key) ?? null,
        setItem: (key, value) => memory.set(key, value),
    };
    const site = runInNewContext(rule + "\nsiteLanguage", {localStorage, navigator: {languages}})(TAGS, [GAME]);
    const {load, save} = site.follow(GAME, {
        load: () => JSON.parse(memory.get(GAME) ?? '["",""]'),
        save(progress, story) {
            if (memory.isFull) return false;
            memory.set(GAME, JSON.stringify([progress, story]));
            return true;
        },
    });
    // What the game reads as its own choice, undefined for Automatic.
    const own = () => load()[0].match(/^language (\S+)$/m)?.[1];
    return {
        list: site.pick, choose: site.choose, own,
        game: () => own() ?? site.pick(),
        options: tag => save("place 7\n" + (tag ? `language ${tag}\n` : ""), "story"),
        first: () => site.automatic()[0],
    };
}
const together = (site, tag, why) => assert.deepEqual([site.list(), site.game()], [tag, tag], why);

const memory = new Map(), site = visit(["es-ES", "en"], memory);
together(site, "es", "the browser");
site.choose("en");
together(site, "en", "picked on the list");
assert.equal(site.first(), "en", "Automatic in the game starts with the choice of the list");
site.options();
together(site, "en", "a save without a language");
site.options("es");
together(site, "es", "the options win over the list");
site.options("es");
together(site, "es");

const kept = memory.get(GAME);
site.choose("en");
together(site, "en", "a newer choice on the list");
assert.equal(site.own(), undefined, "the options show Automatic");
assert.equal(memory.get(GAME), kept, "the list never writes to the save");
together(visit(["es-ES"], memory), "en", "closed without saving");
memory.isFull = true;
assert.equal(site.options("es"), false);
together(site, "en", "a choice that could not be saved");
memory.isFull = false;
site.options("es");
together(site, "es", "the same language picked again in the options");
site.options();
together(site, "en", "back to Automatic, which follows the list");

site.options("en");
site.choose("es");
site.options();
together(site, "es", "the first save after a choice on the list");
site.options("en");
together(site, "en");

for (const damaged of ["", "{", "null", "7", "[]", '{"tag":7}', '{"tag":"fr"}', '{"tag":"toString"}']) {
    const memory = new Map([[LIST, damaged]]), site = visit(["en-GB"], memory);
    together(site, "en", damaged);
    site.options("es");
    together(site, "es", damaged);
}
for (const over of ["", ',"over":null', ',"over":7', ',"over":{"a-game":7}']) {
    const site = visit(["en"], new Map([[LIST, `{"tag":"es"${over}}`]]));
    together(site, "es", over);
    site.options("en");
    together(site, "en", over);
}
