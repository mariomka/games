import { Draw, Frame, Instance, Vertex } from "./layout.mjs";
import { Packed } from "./packed.mjs";

export function geometry(device, memory, phone) {
    const compact = phone && typeof Float16Array === "function";
    let vertices, indices, kept;
    let narrow;
    const meshes = [null], batches = [0];
    const uniform = device.createBuffer({size: Frame.bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    let vertex, index, instances;

    function reset() {
        vertex?.destroy();
        index?.destroy();
        instances?.destroy();
        vertices = new Packed();
        indices = new Packed();
        narrow = phone;
        kept = new Packed();
        meshes.length = batches.length = 1;
    }

    function upload(v, count, i, length) {
        const base = compact ? vertices.compact(memory(), v, count) : vertices.add(memory(), v, count, Vertex.bytes);
        // Indices are local to a mesh. A few maps contain a mesh too big for 16 bits.
        if (count > 65536) narrow = false;
        const first = indices.add(memory(), i, length, 4);
        return meshes.push({base, first, length}) - 1;
    }

    function keep(at, count) {
        return batches.push(kept.add(memory(), at, count, Instance.bytes)) - 1;
    }

    function ready() {
        vertex = vertices.upload(device, GPUBufferUsage.VERTEX);
        index = indices.upload(device, GPUBufferUsage.INDEX, 0, narrow);
        instances = kept.upload(device, usage, 1024 * Instance.bytes);
        batches[0] = kept.size / Instance.bytes;
    }

    // Follow mac/host.m's order, including ghosts behind walls and the second draw of their coats.
    const solid = [], ghost = [], holes = [], shade = [], cut = [];
    function update(frame, at, count, draws, length) {
        const dynamic = count * Instance.bytes;
        if (kept.size + dynamic > instances.size) {
            const bigger = device.createBuffer({size: kept.size + dynamic * 2, usage});
            const copy = device.createCommandEncoder();
            copy.copyBufferToBuffer(instances, 0, bigger, 0, kept.size);
            device.queue.submit([copy.finish()]);
            instances.destroy();
            instances = bigger;
        }
        const bytes = memory();
        device.queue.writeBuffer(uniform, 0, bytes, frame, Frame.bytes);
        device.queue.writeBuffer(instances, kept.size, bytes, at, dynamic);
        const list = new Uint32Array(bytes, draws, length * Draw.bytes / 4);
        solid.length = ghost.length = holes.length = shade.length = cut.length = 0;
        for (let i = 0; i < list.length; i += Draw.bytes / 4) {
            const mask = list[i + Draw.holes / 4];
            const carrier = list[i + Draw.ghosts / 4];
            if (list[i + Draw.shades / 4]) (mask === 1 ? cut : shade).push(i);
            if (carrier) ghost.push(i);
            if (mask) holes.push(i);
            if (!mask && !carrier) solid.push(i);
        }
        return list;
    }

    function bind(pass) {
        pass.setVertexBuffer(0, vertex);
        pass.setVertexBuffer(1, instances);
        pass.setIndexBuffer(index, narrow ? "uint16" : "uint32");
    }

    function draw(pass, list, offsets) {
        for (let n = 0; n < offsets.length; n++) {
            const i = offsets[n];
            const mesh = meshes[list[i + Draw.mesh / 4]];
            const first = batches[list[i + Draw.batch / 4]] + list[i + Draw.first / 4];
            pass.drawIndexed(mesh.length, list[i + Draw.count / 4], mesh.first, mesh.base, first);
        }
    }

    return {buffers: compact ? compactBuffers : buffers, reset, upload, keep, ready, uniform, update, bind, draw,
        solid, ghost, holes, shade, cut};
}

function attributes(layout, fields, first, stepMode) {
    return {
        arrayStride: layout.bytes, stepMode,
        attributes: fields.map((field, i) => ({shaderLocation: first + i, offset: layout[field], format: "float32x4"})),
    };
}

const buffers = [
    attributes(Vertex, ["position", "normal"], 0, "vertex"),
    attributes(Instance, ["placement", "scale", "rotation", "color", "extra"], 2, "instance"),
];
const compactBuffers = [
    {arrayStride: 24, stepMode: "vertex", attributes: [
        {shaderLocation: 0, offset: 0, format: "float32x4"},
        {shaderLocation: 1, offset: 16, format: "float16x4"},
    ]},
    buffers[1],
];
