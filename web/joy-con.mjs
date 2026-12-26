import { controllers, left, right } from "./controllers.mjs";
import { Pad, Snapshot } from "./layout.mjs";

const pads = controllers(Pad, Snapshot);
const data = new DataView(new ArrayBuffer(Snapshot.bytes));
const output = document.querySelector("output");

function panel(side, title, jump) {
    const card = document.querySelector("template").content.firstElementChild.cloneNode(true);
    card.querySelector("h2").textContent = title;
    const dot = card.querySelector("i");
    const checks = card.querySelectorAll("b");
    checks[3].textContent = jump;
    const status = card.querySelector("p");
    document.querySelector(".pads").append(card);
    let turns = 0, last;
    return () => {
        let id, x = 0, y = 0, buttons = 0;
        const count = data.getUint32(Snapshot.pad_count, true);
        for (let i = 0; i < count; i++) {
            const at = Snapshot.pads + i * Pad.bytes;
            const key = data.getBigUint64(at + Pad.id, true);
            if (!(key & side)) continue;
            id = key;
            x = data.getFloat32(at + Pad.stick_x, true);
            y = data.getFloat32(at + Pad.stick_y, true);
            buttons = data.getUint32(at + Pad.buttons, true);
            break;
        }
        if (id !== last) {
            last = id;
            turns = 0;
            for (const check of checks) check.className = "";
        }
        dot.style.transform = "translate(" + x * 37 + "px," + -y * 37 + "px)";
        turns |= (x > 0.6) | (x < -0.6) << 1 | (y > 0.6) << 2 | (y < -0.6) << 3;
        const down = [Math.hypot(x, y) > 0.2, buttons & 256, buttons & 16, buttons & 1];
        checks.forEach((element, i) => {
            element.classList.toggle("held", Boolean(down[i]));
            if (i === 0 ? turns === 15 : down[i]) element.classList.add("seen");
        });
        const done = Array.from(checks).every(check => check.classList.contains("seen"));
        status.textContent = !id ? "Esperando al mando…" : done ? "Prueba completa" : "Conectado";
    };
}

const showLeft = panel(left, "Joy-Con izquierdo", "↓");
const showRight = panel(right, "Joy-Con derecho", "A");
const recent = new Map();
function describe(pad) {
    const pressed = pad.buttons.flatMap((button, i) => button.pressed ? [i] : []);
    let history = recent.get(pad.index);
    if (history?.name !== pad.id) {
        history = {name: pad.id, held: [], sequence: []};
        recent.set(pad.index, history);
    }
    for (const i of pressed) {
        if (history.held.includes(i)) continue;
        history.sequence.push(i);
        if (history.sequence.length > 16) history.sequence.shift();
    }
    history.held = pressed;
    const lines = [
        "Mando " + (pad.index + 1) + " · " + pad.id,
        "mapping: " + JSON.stringify(pad.mapping) + " · " + pad.buttons.length + " botones · " + pad.axes.length + " ejes",
    ];
    const keys = pads.bindings(pad);
    if (keys) {
        lines.push("Saltar " + keys[0] + " · Plantarse " + keys[1] + " o " + keys[4] +
            " · Recoger " + keys[3] + " o " + keys[8] + " · Pausa " + keys[5]);
    } else if (!pad.mapping) {
        lines.push("Sin asignación conocida. Se muestran los datos del navegador.");
    }
    lines.push("Pulsados " + (pressed.join(", ") || "—") + " · Últimos " + (history.sequence.join(" ") || "—"));
    lines.push("Ejes " + pad.axes.map((value, i) => i + "=" + value.toFixed(2)).join("  "));
    return lines.join("\n");
}

function update() {
    const devices = pads.poll(data, document.hasFocus());
    showLeft();
    showRight();
    for (const index of recent.keys()) if (!devices[index]?.connected) recent.delete(index);
    const sources = devices.filter(pad => pad?.connected).map(describe);
    const summary = sources.join("\n\n") || "Chrome aún no ha detectado ningún mando.";
    if (output.textContent !== summary) output.textContent = summary;
    requestAnimationFrame(update);
}
if (navigator.getGamepads) update();
else output.textContent = "Este navegador no permite leer mandos.";
