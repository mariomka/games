// The last record is the story. Blood exchanges the other slots as one delimited string.
const valid = text => typeof text === "string" && text.length < 8192 && !text.includes("|");

export function saveSlots(key, count) {
    function load() {
        try {
            const row = JSON.parse(localStorage.getItem(key));
            if (Array.isArray(row) && row.length === count + 1 && row.every(valid)) {
                return [row.slice(0, count).join("|"), row[count]];
            }
        } catch (error) {
            console.warn("No se pudo leer la partida.", error);
        }
        return ["", ""];
    }

    function save(progress, story) {
        try {
            localStorage.setItem(key, JSON.stringify([...progress.split("|"), story]));
            return true;
        } catch (error) {
            console.warn("No se pudo guardar la partida.", error);
            return false;
        }
    }

    return {load, save};
}
