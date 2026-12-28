// The language of the site: one rule for the page that lists the games and for each game. The
// builds put it inside both pages, so it is known before anything else arrives.
//
// The latest choice wins, made on the list or in the options of a game. A game set to Automatic
// follows the list. Without a choice it is the first language of the browser that we have, or English.
//
// A game keeps its choice in its own save, as a line `language es` of the first record. The list
// never writes there. It keeps `{tag, over}` under a key of its own, where `over` has the choices
// of the games that were already there. Those no longer count, until the player picks one again.
function siteLanguage(tags, saves) {
    const key = "games.language";
    const known = tag => tags.includes(tag) ? tag : undefined;

    function read(name) {
        try {
            return JSON.parse(localStorage.getItem(name));
        } catch {}
    }
    function write(value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch {}
    }
    function said(record) {
        return typeof record === "string" ? known(record.match(/^language (\S+)$/m)?.[1]) : undefined;
    }
    const inGame = save => said(read(save)?.[0]);
    const onList = () => known(read(key)?.tag);
    const isOverruled = save => Boolean(onList() && inGame(save) && read(key).over?.[save] === inGame(save));
    const played = save => isOverruled(save) ? undefined : inGame(save);

    // What the player prefers while no game has a choice that counts, best first.
    const automatic = () => [onList(), ...navigator.languages ?? []].filter(Boolean);
    function preferred() {
        for (const tag of automatic()) {
            const found = known(tag.toLowerCase().split(/[-_]/)[0]);
            if (found) return found;
        }
        return "en";
    }

    return {
        automatic,
        pick: () => saves.map(played).find(Boolean) ?? preferred(),
        choose(tag) {
            write({tag, over: Object.fromEntries(saves.map(save => [save, inGame(save)]))});
        },
        // The slots of `storage.mjs`, where a choice that no longer counts reads as Automatic.
        follow(save, slots) {
            const heard = found => found && isOverruled(save)
                ? found.map(text => text.replace(/^language .*\n/gm, "")) : found;
            return {
                load: () => heard(slots.load()),
                conflict: event => heard(slots.conflict(event)),
                save(progress, story) {
                    const before = played(save), now = said(progress.split("|")[0]);
                    const isSaved = slots.save(progress, story);
                    const isNewChoice = isSaved && now && now !== before;
                    if (isNewChoice && onList()) write({tag: onList(), over: {...read(key).over, [save]: undefined}});
                    return isSaved;
                },
            };
        },
    };
}
