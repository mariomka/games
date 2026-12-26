// engine.c_types generates these assertions from the same Blood structs passed to Wasm.
import { readFileSync } from "node:fs";

const header = readFileSync("engine/mac/types.h", "utf8");
export const structs = {};
for (const [, name, size] of header.matchAll(/sizeof\((\w+)\) == (\d+)/g)) {
    structs[name] = {bytes: Number(size)};
}
for (const [, name, field, offset] of header.matchAll(/offsetof\((\w+), (\w+)\) == (\d+)/g)) {
    structs[name][field] = Number(offset);
}

export const layout = Object.entries(structs).map(([name, value]) =>
    "export const " + name + " = " + JSON.stringify(value) + ";\n").join("");

const fields = header.split("typedef struct Frame {")[1].split("} Frame;")[0];
let size = 0;
const members = [...fields.matchAll(/blood_f32x4 (\w+)(?:\[(\d+)\])?;/g)].map(([, field, count]) => {
    if (structs.Frame[field] !== size) throw new Error("Unrecognised Frame field before " + field);
    size += 16 * Number(count ?? 1);
    return "    " + field + ": " + (count ? "array<vec4f, " + count + ">" : "vec4f") + ",";
});
if (size !== structs.Frame.bytes) throw new Error("Frame layout no longer consists of float4 lanes");

const materials = readFileSync("engine/render.blood", "utf8").split("pub struct Frame")[0];
const constants = [...materials.matchAll(/pub const (\w+): u64 = (\d+)/g)].map(([, name, value]) =>
    "const " + name + " = " + value + "u;");
export const uniforms = [
    "struct Frame {", ...members, "}",
    "@group(0) @binding(0) var<uniform> frame: Frame;",
    ...constants, "",
].join("\n");
