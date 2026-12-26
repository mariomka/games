import { Draw, Frame, Instance, Vertex } from "./layout.mjs";
import { isCompact } from "./packed.mjs";

// The buffers of one landscape. Its chunks arrive over several frames.
export function geometry(device, {vertex, index, kept, narrow, meshes, batches, instanceCount}) {
    const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const make = (size, usage) => device.createBuffer({size, usage: usage | GPUBufferUsage.COPY_DST});
    const own = {
        vertex: make(vertex.size, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_SRC),
        index: make(index.size, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_SRC),
        instances: make(kept.size + 1024 * Instance.bytes, usage),
    };
    // This frame's own instances follow the kept ones.
    batches[0] = instanceCount;
    const writes = [];
    for (const [buffer, {chunks}] of [[own.vertex, vertex], [own.index, index], [own.instances, kept]]) {
        let offset = 0;
        for (const chunk of chunks) {
            const at = offset;
            writes.push(() => device.queue.writeBuffer(buffer, at, chunk));
            offset += chunk.length;
        }
        chunks.length = 0;
    }

    function room(dynamic) {
        if (kept.size + dynamic <= own.instances.size) return;
        const bigger = make(kept.size + dynamic * 2, usage);
        const copy = device.createCommandEncoder();
        copy.copyBufferToBuffer(own.instances, 0, bigger, 0, kept.size);
        device.queue.submit([copy.finish()]);
        own.instances.destroy();
        own.instances = bigger;
    }

    function update(bytes, at, count) {
        room(count * Instance.bytes);
        device.queue.writeBuffer(own.instances, kept.size, bytes, at, count * Instance.bytes);
    }

    function bind(pass) {
        pass.setVertexBuffer(0, own.vertex);
        pass.setVertexBuffer(1, own.instances);
        pass.setIndexBuffer(own.index, narrow ? "uint16" : "uint32");
    }

    function draw(pass, list, offsets) {
        for (let n = 0; n < offsets.length; n++) {
            const i = offsets[n];
            const mesh = meshes[list[i + Draw.mesh / 4]];
            const first = batches[list[i + Draw.batch / 4]] + list[i + Draw.first / 4];
            pass.drawIndexed(mesh.length, list[i + Draw.count / 4], mesh.first, mesh.base, first);
        }
    }

    return {writes, update, bind, draw, buffers: () => Object.values(own)};
}

// Follow mac/host.m's order, including ghosts behind walls and the second draw of their coats.
export function sorter() {
    const solid = [], ghost = [], holes = [], shade = [], cut = [];
    function sort(bytes, draws, length) {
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
    return {sort, solid, ghost, holes, shade, cut};
}

export function uniforms(device) {
    return device.createBuffer({size: Frame.bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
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
export const vertexLayout = phone => isCompact(phone) ? compactBuffers : buffers;
