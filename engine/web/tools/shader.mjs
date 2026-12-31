// The Metal shader is a string in Blood. Share the arithmetic functions that need no Metal
// resources. Keep the two APIs' bindings and entry points separate and fail closed on edits.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { uniforms } from "./layout.mjs";

const source = path => readFileSync(path, "utf8");
const native = source("engine/shader.blood");
const scene = source("engine/web/scene.wgsl");
const effects = source("engine/web/effects.wgsl");
const helpers = ["hash", "noise", "layered", "gathered", "flattened", "snowy", "facet", "icy",
    "scattered", "barren", "woven", "northern_lights", "waxy"];

function translate(metal, name) {
    const pattern = new RegExp("static (float[23]?) " + name + "\\(([^)]*)\\) \\{\\n([\\s\\S]*?)\\n\\}");
    const match = metal.match(pattern);
    if (!match) throw Error("Missing Metal helper " + name);
    const [, type, inputs, code] = match;
    const types = {float: "f32", float2: "vec2f", float3: "vec3f"};
    // WGSL parameters are immutable. Metal's two in-out colours travel back with their coverage.
    const coating = inputs.includes("thread float3 &color");
    const locals = [];
    const args = inputs.replace(", constant Frame &frame", "").replace("thread float3 &color", "float3 color")
        .split(", ").map(field => {
            const [kind, id] = field.split(" ");
            const mutable = new RegExp("^ +" + id + " [*+\\-/]?=", "m").test(code);
            if (mutable) locals.push("    var " + id + " = initial_" + id + ";");
            return (mutable ? "initial_" : "") + id + ": " + types[kind];
        });
    const result = coating ? "vec4f" : types[type];
    let body = code
        .replace(/\b(?:float[23]?|bool|int) (\w+) = /g, "var $1 = ")
        .replace(/, (\w+) = /g, "; var $1 = ")
        .replace(/\bfloat2\(x, y\)/g, "vec2f(f32(x), f32(y))")
        .replace(/\bfloat[23]?\b/g, word => types[word])
        .replace(/if \((.+)\) (return [^;]+|solid = [^;]+);$/gm, "if ($1) { $2; }")
        .replace("else second = min(second, far);", "else { second = min(second, far); }")
        .replace("return size.z >= size.x ? at.xy : at.zy;", "return select(at.zy, at.xy, size.z >= size.x);")
        .replace("smoothstep(0.20, 0.42, off)", "smoothstep(vec2f(0.20), vec2f(0.42), off)")
        .replace("(is_over ? thick.x : thick.y)", "select(thick.y, thick.x, is_over)")
        .replaceAll("(is_over ? 0 : 1)", "select(1, 0, is_over)")
        .replaceAll("(is_over ? 1 : 0)", "select(0, 1, is_over)")
        .replace(/^(\s*[^;?\n]*?= )(.+?) \? (.+?) : (.+?);$/gm, "$1select($4, $3, $2);")
        .replace("smoothstep(0.13, 0.03, length(off))", "(1.0 - smoothstep(0.03, 0.13, length(off)))");
    if (coating) body = body.replace(/return (.+);/g, "return vec4f(color, $1);");
    return ["fn " + name + "(" + args.join(", ") + ") -> " + result + " {", ...locals, body, "}\n"].join("\n");
}

// `clay` says whether the game is made of the materials of night-toys or of those of sky-post, and `mixed` whether a game
// of clay needs both. `finish` can change the last pass.
export function shader(panoramaId, {metal = native, phone = false, clay = false, mixed = false, finish = code => code} = {}) {
    const revision = createHash("sha256").update(metal).digest("hex");
    if (!scene.startsWith("// engine/shader.blood " + revision + "\n")) {
        throw Error("Metal changed. Compare the WebGPU passes, then update the digest in scene.wgsl to " + revision);
    }
    const materials = metal.match(/constant uint FOLIAGE[^;]+;/)?.[0];
    if (!materials) throw Error("Missing Metal material constants");
    for (const [, name, id] of materials.matchAll(/(\w+) = (\d+)/g)) {
        if (!uniforms.includes("const " + name + " = " + id + "u;")) {
            throw Error(name + " differs between the Metal shader and engine/render.blood");
        }
    }
    const shared = helpers.map(name => translate(metal, name));
    const ink = phone ? effects.replace("texture_multisampled_2d", "texture_2d") : effects;
    return ["diagnostic(off, derivative_uniformity);", uniforms, "const PANORAMA = " + panoramaId + "u;",
        "const MULTISAMPLED = " + !phone + ";", "const CLAY = " + clay + ";", "const MIXED = " + mixed + ";", ...shared, scene, finish(ink)].join("\n");
}
