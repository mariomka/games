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
function update() {
    pads.poll(data, document.hasFocus());
    showLeft();
    showRight();
    const sources = [];
    for (const pad of navigator.getGamepads()) {
        if (!pad?.connected) continue;
        const held = pad.buttons.flatMap((button, i) => button.pressed ? [i] : []);
        sources.push(pad.id + " · " + pad.axes.length + " ejes · " + pad.buttons.length +
            " botones · Pulsados " + (held.join(", ") || "—"));
    }
    const summary = sources.join("\n") || "Chrome aún no ha detectado ningún mando.";
    if (output.textContent !== summary) output.textContent = summary;
    requestAnimationFrame(update);
}
if (navigator.getGamepads) update();
else output.textContent = "Este navegador no permite leer mandos.";
