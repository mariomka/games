// Plays the real page in Chrome with fingers, keys and a controller, and breaks what it waits for. It serves the
// build itself. Run it with "just quiz-night-test-web", or some of it:
// node quiz-night/web/page-test.mjs [--pictures DIR] [WORDS OF A CHECK]
import assert from "node:assert/strict";
import { playing, screens, serving, wait } from "./player.mjs";

const args = process.argv.slice(2);
const from = args.indexOf("--pictures");
const pictures = from < 0 ? undefined : args.splice(from, 2)[1];
const wanted = args.join(" ");
const checks = [];
const check = (name, screen, run, options) => { if (name.includes(wanted)) checks.push({name, screen, run, options}); };

// A game already on the table, so a check starts where it matters.
function turn(changes = {}) {
    const names = ["Ana", "Leo", "Mamá", "Papá", "Peque", "Tía", "Tío", "Jugador 8"];
    return {
        phase: "Pass", count: 2, seated: true, goal: 3, turn: 0, cursor: 0, die: 4, step: 0, category: 0,
        card: {prompt: "", answers: [], right: 0}, is_final: false, awarded: false, seed: 7,
        players: names.map((name, piece) => ({name, piece, child: piece === 1, deck_chosen: true, space: 36, earned: 0})),
        piles: Array.from({length: 12}, () => ({used: [], carried: 0})), ...changes,
    };
}
// Only the first opening finds it. A reload has to keep what the game itself saved.
const keep = (tab, game) => tab("Page.addScriptToEvaluateOnNewDocument", {source:
    "if (!sessionStorage.kept) { sessionStorage.kept = 1; localStorage.setItem('lo-tengo.partida.v1', " + JSON.stringify(JSON.stringify(game)) + "); }"});

const settled = 380;
const has = words => seen => seen.labels.some(label => words instanceof RegExp ? words.test(label.words) : label.words === words);
const phase = name => seen => seen.game?.phase === name;

// Plays until somebody wins, always with the right answer. `act` knows how to do each thing with one kind of control.
async function win({see, until, look}, act, screen) {
    const seenPhases = new Set();
    for (const end = Date.now() + 100_000; Date.now() < end; await wait(50)) {
        const {game, labels} = await see();
        const isNew = !seenPhases.has(game.phase);
        seenPhases.add(game.phase);
        if (game.phase === "Winner") { await wait(1200); await look(screen + "-winner"); return seenPhases; }
        if (game.phase === "Walk" || labels.some(({words}) => words.startsWith("Tirando"))) continue;
        await wait(settled);
        if (isNew) await look(screen + "-" + game.phase.toLowerCase());
        await act[game.phase.toLowerCase()](game);
        await until("something after " + game.phase, seen => seen.game.phase !== game.phase || seen.game.turn !== game.turn);
    }
    assert.fail("Nobody won");
}

const byTouch = ({choose, until}) => ({
    pass: () => choose(/^(Tirar el dado|Ir a la final)$/),
    move: () => choose(/^Ir a/),
    category: () => choose("Historia"),
    async question({card}) {
        await choose(card.answers[card.right]);
        await until("the mark", seen => seen.game.cursor === card.right);
        await choose("Confirmar");
    },
    reveal: () => choose("Continuar"),
});

for (const screen of ["iphone", "upright", "desktop"]) check("a whole game with taps, " + screen, screen, async player => {
    const {choose, until, start, see, look, touch, evaluate, write} = player;
    await start();
    assert.equal((await see()).sounds, 0, "silent until somebody touches it");
    await wait(settled);
    await choose("Partida nueva");
    await until("the count", has(/Cuántos/));
    await wait(settled);
    for (let count = 5; count > 2; count--) {
        await choose(touch ? "‹" : /‹ +\d/, touch ? {nth: 1} : {part: 0.1});
        await until("one less", seen => seen.game.count === count - 1);
    }
    await look(screen + "-count");
    await choose("Siguiente");
    await until("the first person", has(/Jugador 1 de 2/));
    await wait(settled);
    if (touch) {
        await choose("Abuela");
        await until("the sheet to write", seen => seen.isWriting);
        assert.equal(await evaluate(() => document.activeElement.closest("#writing") !== null), true, "the keyboard of the phone comes up");
        await write("Íñigo Ñuú");
        await look(screen + "-writing");
        await evaluate(() => document.querySelector("#writing button").click());
        await until("the end of the writing", seen => !seen.isWriting);
        await until("the name", has("Íñigo Ñuú"));
        await choose("›", {nth: 2});
        await until("a child", seen => seen.game.players[0].child);
        await choose("›", {nth: 1});
        await until("another toy", seen => seen.game.players[0].piece !== 0);
    }
    await look(screen + "-player");
    await choose("Siguiente jugador");
    await until("the second person", has(/Jugador 2 de 2/));
    await wait(settled);
    await choose("Listo");
    await wait(settled);
    await until("the lengths", has(/^Corta/));
    await look(screen + "-length");
    await choose(/^Corta/);
    await until("the first turn", phase("Pass"));
    const phases = await win(player, byTouch(player), screen);
    assert.ok(phases.has("Question") && phases.has("Reveal"));
    const {sounds, log, game} = await see();
    assert.ok(sounds > 10, "sounds: " + sounds);
    if (touch) assert.equal(game.players[0].name, "Íñigo Ñuú");
    await choose("Volver al inicio");
    await until("the start", has("Partida nueva"));
    assert.deepEqual(log, []);
});

check("a mouse in a hurry", "desktop", async player => {
    const {start, until, see, tab, press} = player;
    const label = (labels, words) => labels.find(label => words.test(label.words));
    // Each button as soon as it is on the page, each in another place, and once after a key.
    const click = async (words, times = 1) => {
        const [x, y, wide, high] = label((await until("the words " + words, has(words))).labels, words).box;
        const at = {x: x + wide / 2, y: y + high / 2, button: "left"};
        for (let n = 1; n <= times; n++) for (const type of ["mousePressed", "mouseReleased"]) await tab("Input.dispatchMouseEvent", {type, ...at, clickCount: n});
    };
    await start();
    await wait(settled);
    for (let round = 0; round < 3; round++) {
        await click(/^Partida nueva$/);
        await click(/Siguiente$/);
        await until("the first person", has(/Jugador 1 de/), 2);
        await click(/Atrás$/);
        await until("the count", has(/Cuántos/), 2);
        // The same place again would be a double click.
        await wait(settled);
        await click(/Atrás$/);
        await until("the start", has(/^Partida nueva$/), 2);
        await press("ArrowRight");
        await wait(settled);
    }
    // The second half of a double click stays out of the next screen.
    await click(/^Partida nueva$/);
    await until("the count", has(/Cuántos/), 2);
    await wait(settled);
    await click(/Siguiente$/, 2);
    await wait(settled);
    assert.ok(has(/Jugador 1 de/)(await see()), "a double click went through to the next person");
    assert.deepEqual((await see()).log, []);
});

check("a whole game with keys", "desktop", async player => {
    const {press, until, start, see, write, look} = player;
    await start();
    await press("Enter");
    await until("the count", has(/Cuántos/));
    for (let count = 5; count > 1; count--) await press("ArrowLeft");
    await until("nobody else", seen => seen.game.count === 1);
    await press("Enter");
    await until("the name", has(/Nombre/));
    await write("Mélè");
    await until("the letters", seen => seen.game.players[0].name === "Mélè");
    await press("Backspace");
    await until("one letter less", seen => seen.game.players[0].name === "Mél");
    await press("Enter");
    await press("ArrowRight");
    await until("another toy", seen => seen.game.players[0].piece !== 0);
    await press("Enter");
    await press("Enter");
    await until("the lengths", has(/Corta/));
    await press("Enter");
    await until("the first turn", phase("Pass"));
    await win(player, {
        pass: () => press("Enter"), move: () => press("Enter"), category: () => press("Enter"), reveal: () => press("Enter"),
        async question({card}) {
            await press("ArrowDown");
            for (let n = 0; n < 5 && (await see()).game.cursor !== card.right; n++) await press("ArrowDown");
            await press("Enter");
        },
    }, "keys");
    assert.ok(has(/Intro/)(await see()), "hints of the keyboard");
    assert.deepEqual((await see()).log, []);
    await look("keys-end");
});

check("a whole game with a controller", "desktop", async player => {
    const {push, until, start, see} = player;
    await keep(player.tab, turn({count: 1}));
    await start();
    await push(undefined);
    await until("hints of the controller", seen => seen.labels.some(({words}) => words.includes("@a")));
    await push(0);
    await until("the turn", has(/Tirar el dado/));
    await win(player, {
        pass: () => push(0), move: () => push(0), category: () => push(0), reveal: () => push(0),
        async question({card}) {
            await push(undefined, 0, 1);
            for (let n = 0; n < 5 && (await see()).game.cursor !== card.right; n++) await push(undefined, 0, 1);
            await push(0);
        },
    }, "controller");
    // The hints follow whatever somebody used last.
    await player.press("ArrowRight");
    await until("hints of the keyboard", seen => seen.labels.some(({words}) => words.includes("Intro")));
    await player.tap(5, 5);
    await until("buttons instead of keys", seen => !seen.labels.some(({words}) => /Intro|@a/.test(words)));
    assert.deepEqual((await see()).log, []);
});

check("lit spaces and stray fingers", "iphone", async ({tab, start, see, until, choose, finger, look, evaluate, width, height}) => {
    await keep(tab, turn({phase: "Move", cursor: 0, players: turn().players.map((player, n) => ({...player, space: n ? 36 : 0}))}));
    // The page keeps clear of the notch, and the board under it does not move.
    await tab("Emulation.setSafeAreaInsetsOverride", {insets: {top: 0, left: 47, right: 47, bottom: 21}});
    await start();
    await wait(settled);
    await choose(/^Seguir|^Continuar/);
    await until("the board", has("Ir aquí"));
    await until("what to do", has("Toca una casilla iluminada"));
    await wait(1700);
    await look("lit");
    // Somebody else's thumb rests on the edge of the glass each time.
    for (const [x, y, category] of [[365, 127, "Geografía"], [478, 127, "Ciencia y naturaleza"], [365, 170, "Deportes y juegos"]]) {
        await finger("touchStart", [2, height / 2, 5]);
        await finger("touchStart", [2, height / 2, 5], [x, y, 1]);
        await finger("touchEnd");
        await until("the space under the finger", has(category));
    }
    assert.equal((await see()).game.phase, "Move", "one tap only marks it");
    // A release that never comes must not leave the glass dead.
    await finger("touchStart", [400, 5]);
    await evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await finger("touchCancel");
    for (let n = 0; n < 2; n++) { await finger("touchStart", [478, 127]); await finger("touchEnd"); await wait(150); }
    await until("the walk", seen => seen.game.phase !== "Move");
    assert.deepEqual((await see()).log, []);
    assert.ok(width > height);
});

const card = {prompt: "¿Cuál de estos animales pone huevos?", answers: ["El perro", "La gallina", "El gato", "La vaca"], right: 1};
check("a reload in the middle of a question", "iphone", async ({tab, start, see, until, choose, look, evaluate}) => {
    await keep(tab, turn({phase: "Question", card, cursor: 2, category: 2}));
    await start();
    await wait(settled);
    await look("resume");
    await choose(/^Seguir|^Continuar/);
    await until("the question", has(card.prompt));
    await wait(settled);
    await choose(card.answers[0]);
    await until("the first mark", seen => seen.game.cursor === 0);
    await start("?again");
    await wait(settled);
    await choose(/^Seguir|^Continuar/);
    await until("the same question", has(card.prompt));
    const {game} = await see();
    assert.deepEqual([game.phase, game.cursor, game.card, game.turn], ["Question", 0, card, 0]);
    // Back in the browser pauses. From the start screen it leaves the site.
    await wait(settled);
    await evaluate(() => history.back());
    await until("the pause", has("Pausa"));
    await wait(settled);
    await look("pause");
    assert.ok(!(await see()).labels.some(({words}) => /Intro/.test(words)), "a phone has no such key");
    assert.ok(!(await see()).labels.some(({words}) => /Salir|Cerrar/.test(words)), "nothing closes a browser tab");
    const sound = seen => seen.labels.find(({words}) => words.match(/efectos|Silencio/)).words;
    const before = sound(await see());
    await choose(/efectos|Silencio/, {part: 0.95});
    await until("another volume", seen => sound(seen) !== before);
    await choose(/Volver al inicio|^Inicio/);
    await until("the start", has("Partida nueva"));
    await wait(settled);
    await choose("Partida nueva");
    await wait(settled);
    await choose(/^Larga/);
    await until("the warning", has(/borrará/));
    await wait(settled);
    await look("replace");
    await choose(/Seguir|Conservar|Volver|No/);
    await wait(settled);
    assert.equal((await see()).game.phase, "Question", "nothing is lost by changing one's mind");
    assert.deepEqual((await see()).log, []);
});

check("another GPU in the middle of a question", "desktop", async ({tab, start, see, until, press, look, evaluate}) => {
    await keep(tab, turn({phase: "Question", card, cursor: 2, category: 2}));
    await start();
    await press("Enter");
    await until("the question", has(card.prompt));
    await evaluate(() => window.probe.devices[0].destroy());
    await until("another GPU", seen => seen.devices === 2);
    const {draws} = await see();
    await until("more pictures", seen => seen.draws > draws + 30 && !seen.isCovered);
    await look("gpu");
    assert.equal((await see()).game.phase, "Question");
});

check("turning the phone", "iphone", async ({tab, start, until, resize, look, see}) => {
    await keep(tab, turn({phase: "Question", card, cursor: 2, category: 2, count: 8}));
    await start();
    await resize(390, 844);
    await wait(700);
    await look("turned");
    await resize(844, 390);
    await until("more pictures", seen => seen.draws > 60);
    assert.deepEqual((await see()).log, []);
});

check("a browser that cannot save", "iphone", async ({tab, start, choose, until, look, see}) => {
    await tab("Page.addScriptToEvaluateOnNewDocument", {source: "Storage.prototype.setItem = () => { throw Error('full'); }"});
    await start();
    await wait(settled);
    await choose("Partida nueva");
    await wait(settled);
    await choose("›");
    await until("the warning", has("No se ha podido guardar"));
    await look("unsaved");
    assert.equal((await see()).log.length, 1, "it says so once");
});

for (const [what, url] of [["program", "*/game.wasm"], ["questions", "*/questions/children.tsv"], ["paintings", "*/art/card.webp"], ["code", "*/game.mjs"]]) {
    check("without the " + what, "iphone", async ({tab, open, until, look, evaluate, address}) => {
        await tab("Network.enable");
        await tab("Network.setBlockedURLs", {urls: [url]});
        await open(address);
        await until("the message", seen => /No se ha podido/.test(seen.words), 45);
        assert.ok(await evaluate(() => !document.querySelector("main a").hidden), "a way to try again");
        await look("without-" + what);
        await tab("Network.setBlockedURLs", {urls: []});
        await evaluate(() => document.querySelector("main a").click());
        await until("the game after all", seen => !seen.isCovered && seen.draws > 3, 30);
    });
}

check("a connection that comes back, and one that goes", "iphone", async ({tab, open, until, choose, see, address}) => {
    await tab("Network.enable");
    await tab("Network.setBlockedURLs", {urls: ["*/questions/*", "*/art/title.webp"]});
    await open(address);
    await wait(300);
    await tab("Network.setBlockedURLs", {urls: []});
    await until("the first picture", seen => !seen.isCovered, 30);
    // From here on there is nothing left to download.
    await tab("Network.emulateNetworkConditions", {offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0});
    await wait(settled);
    await choose("Partida nueva");
    await until("the count", has(/Cuántos/));
    assert.ok(!(await see()).isCovered);
});

// Every question of both decks on every size: no word may stick out of its box, on a phone or anywhere else.
for (const screen of Object.keys(screens).filter(name => name !== "upright")) check("every question fits, " + screen, screen, async ({start, evaluate, touch}) => {
    await start();
    const bad = await evaluate(async (touch, base) => {
        const {measure} = await import("./page.mjs");
        const heights = measure(touch);
        const {probe} = window, {game, handle} = probe;
        const wrong = [], smallest = {size: Infinity}, scale = touch ? 1 : 1 / devicePixelRatio;
        let shown = 0;
        async function show(turn) {
            const bytes = new TextEncoder().encode(JSON.stringify(turn)), at = game.blood_alloc(bytes.length, 16);
            new Uint8Array(game.memory.buffer, at, bytes.length).set(bytes);
            game.quiz_show(handle, at, bytes.length);
            game.blood_free(at, bytes.length);
            game.quiz_tick(handle, 0.016);
            shown++;
            for (const {words, box: [, , w, h], size, face} of probe.labels) {
                if (/\[/.test(words)) continue;
                if (!words.startsWith("WWW") && size * scale < smallest.size) Object.assign(smallest, {size: size * scale, words});
                const high = heights(words, size, face, w);
                if (high > h + 1) wrong.push([words, Math.round(w), Math.round(h), Math.round(size), Math.round(high)].join(" | "));
            }
        }
        for (const [deck, child] of [["adults", false], ["children", true]]) {
            const text = await (await fetch("questions/" + deck + ".tsv")).text();
            const rows = text.split("\n").filter(row => row.trim() && !row.startsWith("#")).map(row => row.split("\t"));
            for (const [n, row] of rows.entries()) {
                const answers = row.slice(2).filter(Boolean).slice(0, child ? 3 : 4);
                const players = base.players.map(player => ({...player, child}));
                const card = {prompt: row[1], answers, right: 0};
                await show({...base, players, phase: "Question", card, cursor: n % answers.length, category: n % 6, is_final: n % 2 === 0});
                await show({...base, players, phase: "Reveal", card, cursor: n % 2, category: n % 6, awarded: true, is_final: false});
                if (n % 60 === 59) await new Promise(resolve => setTimeout(resolve));
            }
        }
        const long = {...base, count: 8, players: base.players.map(player => ({...player, name: "WWWWWWWWWWWW", earned: 63})), goal: 6};
        for (const phase of ["Pass", "Move", "Walk", "Category", "Winner"]) await show({...long, phase});
        for (let space = 0; space < 37; space++) for (let cursor = 0; cursor < 3; cursor++) {
            await show({...long, phase: "Move", die: 2, cursor, players: long.players.map(player => ({...player, space, earned: space % 2 * 63}))});
        }
        return {wrong: [...new Set(wrong)], count: shown, smallest};
    }, !!touch, turn());
    assert.ok(bad.count > 1000, "only " + bad.count);
    assert.deepEqual(bad.wrong.slice(0, 12), [], bad.wrong.length + " do not fit");
    console.log("  " + screen + ": " + bad.count + " pages, smallest letters " + bad.smallest.size.toFixed(1) + " px: " + bad.smallest.words);
    if (touch) assert.ok(bad.smallest.size >= ({tablet: 12, low: 14}[screen] ?? 16), "too small");
});

assert.ok(checks.length, "no check has those words");
const failed = [];
await serving(async address => {
    // Each has a Chrome of its own. A few at a time leave the computer usable.
    const next = async () => {
        for (let one; one = checks.shift();) {
            const since = Date.now();
            try {
                await playing(address, one.screen, player => one.run({...player, address}), {pictures, ...one.options});
                console.log("passed: " + one.name + " (" + ((Date.now() - since) / 1000).toFixed(0) + " s)");
            } catch (error) {
                failed.push(one.name);
                console.error("FAILED: " + one.name + "\n" + (error.stack ?? error));
            }
        }
    };
    await Promise.all(Array.from({length: Number(process.env.WEB_CHROMES ?? 3)}, next));
});
assert.deepEqual(failed, []);
