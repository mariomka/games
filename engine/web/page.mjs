import { Label } from "./layout.mjs";
import { icons as touchIcons } from "./touch-icons.mjs";

const capInk = "#2b2145", owners = ["#f78c73", "#61c7c7", "#fff"];
const angles = {"↑": 0, "↓": Math.PI, "→": Math.PI / 2, "←": -Math.PI / 2};
const decoder = new TextDecoder();
function font(face, size) {
    return face === 2 ? "700 " + size + "px Kalam" : (face === 1 ? "900 " : "700 ") + size + "px Nunito";
}

function box(ctx, color, x, y, w, h, radius) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
}

const faces = ["north", "east", "south", "west"];
const touch = new Map(Object.entries(touchIcons).map(([name, path]) => ["@:" + name, new Path2D(path)]));
const icons = new Set(["stick", "menu", "circle", "cross", "triangle", "square", ...faces, ...touch.keys()]);

function symbol(ctx, icon, size) {
    ctx.scale(size, size);
    ctx.strokeStyle = capInk;
    ctx.lineWidth = 0.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (touch.has(icon)) {
        ctx.scale(1 / 24, 1 / 24);
        ctx.translate(-12, -12);
        ctx.lineWidth = 2.2;
        ctx.lineJoin = "round";
        ctx.stroke(touch.get(icon));
        return;
    } else if (faces.includes(icon)) {
        ctx.lineWidth = 0.05;
        for (const face of faces) {
            const selected = icon === face;
            ctx.beginPath();
            ctx.arc(0, -0.32, selected ? 0.16 : 0.1, 0, Math.PI * 2);
            if (selected) ctx.fill();
            else ctx.stroke();
            ctx.rotate(Math.PI / 2);
        }
        return;
    } else if (icon === "square") {
        ctx.rect(-0.28, -0.28, 0.56, 0.56);
    } else if (icon === "circle") {
        ctx.arc(0, 0, 0.33, 0, Math.PI * 2);
    } else if (icon === "cross") {
        for (const sign of [-1, 1]) {
            ctx.moveTo(-0.27, sign * 0.27);
            ctx.lineTo(0.27, -sign * 0.27);
        }
    } else if (icon === "triangle") {
        ctx.moveTo(0, -0.37);
        ctx.lineTo(0.35, 0.27);
        ctx.lineTo(-0.35, 0.27);
        ctx.closePath();
    } else if (icon === "menu") {
        for (const y of [-0.24, 0, 0.24]) {
            ctx.moveTo(-0.32, y);
            ctx.lineTo(0.32, y);
        }
    } else {
        ctx.arc(-0.14, -0.18, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.moveTo(-0.14, -0.18);
        ctx.lineTo(0.04, 0.28);
        ctx.moveTo(-0.35, 0.32);
        ctx.lineTo(0.35, 0.32);
    }
    ctx.stroke();
}

function keycap(ctx, part, x, middle, size) {
    const {width, height, owner, text} = part;
    const line = Math.max(1, size * 0.09), y = middle - height / 2;
    box(ctx, capInk, x + line, y + line, width - line * 2, height - line * 2, size * 0.36);
    box(ctx, owners[owner], x + line * 2, y + line * 2, width - line * 4, height - line * 4 - size * 0.12, size * 0.28);
    ctx.save();
    ctx.translate(x + width / 2, middle - size * 0.06);
    ctx.fillStyle = capInk;
    if (part.icon) {
        symbol(ctx, text, size);
    } else if (part.arrows) {
        ctx.strokeStyle = capInk;
        ctx.lineWidth = size * 0.1;
        ctx.lineCap = "round";
        const start = (part.arrows.length - 1) / 2;
        for (const [i, arrow] of part.arrows.entries()) {
            ctx.save();
            ctx.translate((i - start) * size * 0.95, 0);
            ctx.rotate(angles[arrow]);
            ctx.beginPath();
            ctx.moveTo(0, size * 0.33);
            ctx.lineTo(0, -size * 0.33);
            ctx.moveTo(-size * 0.27, -size * 0.06);
            ctx.lineTo(0, -size * 0.33);
            ctx.lineTo(size * 0.27, -size * 0.06);
            ctx.stroke();
            ctx.restore();
        }
    } else {
        ctx.font = font(1, size * 0.82);
        ctx.textAlign = "center";
        const shift = text.startsWith("⇧ ");
        if (shift) {
            ctx.save();
            ctx.translate(-width / 2 + size * 0.73, 0);
            ctx.scale(size, size);
            ctx.strokeStyle = capInk;
            ctx.lineWidth = 0.09;
            ctx.beginPath();
            ctx.moveTo(-0.13, 0.3);
            for (const [px, py] of [[-0.13, 0], [-0.32, 0], [0, -0.32], [0.32, 0], [0.13, 0], [0.13, 0.3]]) ctx.lineTo(px, py);
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
        }
        ctx.fillText(shift ? text.slice(2) : text, shift ? size * 0.48 : 0, size * 0.05);
    }
    ctx.restore();
}

function linesOf(ctx, words, size, face, width, button, phone) {
    const lines = [];
    // Elsewhere a row a little too long is squeezed. A phone never shrinks its letters.
    const slack = phone ? 1 : 1.02;
    let line;
    function next() {
        line = {width: 0, height: size * (face === 2 ? (phone ? 1.28 : 1.60) : 1.2), parts: []};
        lines.push(line);
    }
    next();
    ctx.font = font(face, size);
    let gap = 0;
    for (const [token, owner, name] of words.matchAll(/\[([012]):([^\]]+)\]|\n|[^\S\n]+|[^\s[]+|\[/g)) {
        if (token === "\n") { next(); gap = 0; continue; }
        if (!token.trim()) { gap += ctx.measureText(token).width; continue; }
        let part;
        if (owner) {
            const text = name.startsWith("@") ? button(name) : name.replace("⌘", "Cmd");
            const icon = icons.has(text);
            ctx.font = font(1, size * 0.82);
            const title = text.startsWith("⇧ ") ? text.slice(2) : text;
            const arrows = /^[↑↓←→ ]+$/.test(text) ? text.split(" ") : null;
            const wide = icon ? 0 : arrows ? arrows.length * size * 0.95 - size * 0.25
                : ctx.measureText(title).width + (title === text ? 0 : size * 0.96);
            const height = Math.ceil(size * 1.5);
            part = {text, owner, arrows, icon, width: Math.max(height, Math.ceil(wide + size * 0.8)), height};
            ctx.font = font(face, size);
        } else if (token === "●" || token === "○") {
            part = {dot: true, filled: token === "●", width: size * 0.8, height: 0};
        } else {
            part = {text: token, width: ctx.measureText(token).width, height: 0};
        }
        if (line.width && line.width + gap + part.width > width * slack) next();
        part.x = line.width + (line.width ? gap : 0);
        line.width = part.x + part.width;
        line.height = Math.max(line.height, part.height);
        line.parts.push(part);
        gap = 0;
    }
    return lines;
}

// The height of a text at this size, for a game that fits its letters to their boxes. Too much for any box if a word
// is wider than its line.
export function measure(phone) {
    const ctx = new OffscreenCanvas(1, 1).getContext("2d");
    const known = new Map();
    return (words, size, face, width) => {
        const key = [face, size, width, words].join(" ");
        if (known.has(key)) return known.get(key);
        const room = width / advanceOf(face);
        const lines = linesOf(ctx, words, size, face, room, name => name, phone);
        const isWide = lines.some(line => line.width > room * 1.001);
        const height = isWide ? 1e6 : lines.reduce((sum, line) => sum + line.height, 0);
        if (known.size > 2000) known.clear();
        known.set(key, height);
        return height;
    };
}

// The local fonts have different advances and baselines from the two native faces.
const advanceOf = face => face === 2 ? 0.96 : 0.95;

function label(ctx, data, words, pictures, button, phone) {
    const f = at => data.getFloat32(at, true);
    const u = at => data.getUint32(at, true);
    const color = at => "rgba(" + [f(at) * 255, f(at + 4) * 255, f(at + 8) * 255, f(at + 12)].join(",") + ")";
    const x = f(Label.rect), y = f(Label.rect + 4), w = f(Label.rect + 8), h = f(Label.rect + 12);
    const radius = f(Label.shape), border = f(Label.shape + 4), drop = f(Label.shape + 8), tilt = f(Label.shape + 12);
    const picture = u(Label.picture);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(tilt * Math.PI / 180);
    if (picture) {
        const image = pictures.get(picture);
        if (image) ctx.drawImage(image, -w / 2, -h / 2, w, h);
        return;
    }
    const size = phone ? Math.max(16, f(Label.size)) : f(Label.size), face = u(Label.face), align = u(Label.align);
    const start = u(Label.start), text = decoder.decode(words.subarray(start, start + u(Label.length)));
    const advance = advanceOf(face);
    // A hugging panel keeps paper on both sides of the words, so they wrap before its edge.
    const paper = align === 2 ? size * 2.2 : 0, room = w - paper;
    const lines = linesOf(ctx, text, size, face, room / advance, button, phone);
    if (phone && face === 2) {
        // A fifth line can fit in a narrow letter with tighter leading at the same type size.
        const leading = Math.max(size * 1.08, h / lines.length);
        for (const line of lines) line.height = Math.min(line.height, leading);
    }
    const height = lines.reduce((sum, line) => sum + line.height, 0);
    const width = Math.max(...lines.map(line => line.width)) * advance;
    const panel = f(Label.panel + 12) > 0;
    if (panel) {
        const wide = align === 2 ? Math.min(w, Math.ceil(width) + paper) : w;
        const outer = (ink, dy) => box(ctx, ink, -wide / 2 - border, -h / 2 - border + dy,
            wide + 2 * border, h + 2 * border, radius + border);
        if (drop > 0) outer("rgba(26,18,51,0.35)", drop);
        outer(color(Label.border), 0);
        box(ctx, color(Label.panel), -wide / 2, -h / 2, wide, h, radius);
    }
    if (!text) return;
    const fit = phone ? 1 : Math.min(1, room / width, h / height);
    ctx.scale(fit * advance, fit);
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = border * 2;
    ctx.strokeStyle = color(Label.border);
    ctx.fillStyle = color(Label.color);
    let top = -height / 2;
    for (const line of lines) {
        const left = align === 1 ? -w / (fit * advance) / 2 : -line.width / 2;
        const mid = top + line.height / 2 + size * (face === 2 ? 0.28 : 0.095);
        for (const part of line.parts) {
            const at = left + part.x;
            if (part.owner) {
                ctx.save();
                keycap(ctx, part, at, mid, size);
                ctx.restore();
            } else if (part.dot) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(at + part.width / 2, mid, size * 0.30, 0, Math.PI * 2);
                ctx.strokeStyle = ctx.fillStyle;
                ctx.lineWidth = size * 0.09;
                ctx.stroke();
                if (part.filled) ctx.fill();
                ctx.restore();
            } else {
                if (!panel && border > 0) {
                    if (drop) ctx.strokeText(part.text, at, mid + drop);
                    ctx.strokeText(part.text, at, mid);
                }
                ctx.fillText(part.text, at, mid);
            }
        }
        top += line.height;
    }
}

export function page(canvas, memory, pictures, upload, button, view) {
    const sheet = new OffscreenCanvas(1, 1);
    const ctx = sheet.getContext("2d");
    // Keep the last page while it lacks pictures or shows buttons that can change with the pad.
    let waiting, painted, missing = 0;
    const buttons = new Map();
    function symbolFor(name) {
        const symbol = button(name);
        buttons.set(name, symbol);
        return symbol;
    }
    function needsPaint() {
        if (pictures.missing < missing) return true;
        for (const [name, symbol] of buttons) if (button(name) !== symbol) return true;
        return false;
    }
    // A page stays off the screen until its pictures are decoded. The last one stays and the game goes on.
    function refresh() {
        const next = waiting ?? (painted && needsPaint() ? painted : undefined);
        if (!next) return;
        const {labels, words, count, visible} = next;
        if (!pictures.prepare(visible)) return;
        waiting = undefined;
        missing = pictures.missing;
        buttons.clear();
        if (sheet.width !== canvas.width || sheet.height !== canvas.height) {
            sheet.width = canvas.width;
            sheet.height = canvas.height;
        }
        ctx.resetTransform();
        ctx.clearRect(0, 0, sheet.width, sheet.height);
        if (view) {
            ctx.save();
            ctx.scale(sheet.width / canvas.clientWidth, sheet.height / canvas.clientHeight);
            ctx.translate(view.offsetLeft, view.offsetTop);
            ctx.beginPath();
            ctx.rect(0, 0, view.clientWidth, view.clientHeight);
            ctx.clip();
            ctx.translate(0, -view.scrollTop);
        }
        for (let n = 0; n < count; n++) {
            ctx.save();
            label(ctx, new DataView(labels, n * Label.bytes, Label.bytes), words, pictures, symbolFor, !!view);
            ctx.restore();
        }
        if (view) ctx.restore();
        painted = missing || buttons.size ? next : undefined;
        upload(sheet);
    }
    function write(at, count, text, length) {
        const bytes = memory();
        const labels = bytes.slice(at, at + count * Label.bytes), words = new Uint8Array(bytes, text, length).slice();
        const data = new DataView(labels);
        const visible = new Set();
        for (let n = 0; n < count; n++) {
            const id = data.getUint32(n * Label.bytes + Label.picture, true);
            if (id) visible.add(id);
        }
        waiting = {labels, words, count, visible};
        refresh();
    }
    return {write, refresh, get isWaiting() { return !!waiting; }};
}
