const key = "correo-del-cielo.v1";
const preview = "correo-del-cielo.islas.v1";
const valid = text => typeof text === "string" && text.length < 8192 && !text.includes("|");

export function load() {
    try {
        const current = JSON.parse(localStorage.getItem(key));
        if (Array.isArray(current) && current.length === 9 && current.every(valid)) {
            return [current.slice(0, 8).join("|"), current[8]];
        }
        const old = JSON.parse(localStorage.getItem(preview));
        if (Array.isArray(old) && old.length === 2 && old.every(valid)) return old;
    } catch (error) {
        console.warn("No se pudo leer la partida.", error);
    }
    return ["", ""];
}

export function save(progress, story) {
    try {
        localStorage.setItem(key, JSON.stringify([...progress.split("|"), story]));
    } catch (error) {
        console.warn("No se pudo guardar la partida.", error);
    }
}
