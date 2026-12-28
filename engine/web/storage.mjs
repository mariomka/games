// The last record is the story. Blood exchanges the other slots as one delimited string.
const valid = text => typeof text === "string" && text.length < 8192 && !text.includes("|");

export function saveSlots(key, count) {
    let read, written;
    function slots(text) {
        const row = JSON.parse(text);
        const hasSlots = Array.isArray(row) && row.length === count + 1;
        if (!hasSlots) return;
        // Keep the positions intact so one damaged record cannot erase the others.
        const safe = row.map(record => valid(record) ? record : "");
        return [safe.slice(0, count).join("|"), safe[count]];
    }

    function load() {
        read = undefined;
        try {
            read = localStorage.getItem(key);
            return slots(read) ?? ["", ""];
        } catch (error) {
            console.warn("No se pudo leer la partida.", error);
        }
        return ["", ""];
    }

    function save(progress, story) {
        // null means no game yet. A failed read can hide another window's progress.
        if (read === undefined) return false;
        try {
            const value = JSON.stringify([...progress.split("|"), story]);
            localStorage.setItem(key, value);
            written = {before: read, value};
            return true;
        } catch (error) {
            console.warn("No se pudo guardar la partida.", error);
            return false;
        }
    }

    // Both tabs can read the same old value. If ours won, replay the change
    // against the earlier write that was still on its way when we saved.
    function conflict(event) {
        const sameBase = written && event.key === key && event.oldValue === written.before;
        if (!sameBase || !event.newValue || event.newValue === written.value) return;
        try {
            const stillOurs = event.storageArea === localStorage && localStorage.getItem(key) === written.value;
            if (!stillOurs) return;
            read = written.value;
            return slots(event.newValue);
        } catch (error) {
            console.warn("No se pudo leer la partida.", error);
        }
    }

    return {load, save, conflict};
}
