// Vertices, indices and kept instances of a landscape, gathered in even chunks. The builder fills them
// outside the game's thread and the renderer uploads them one at a time, then lets go of each.

export const CHUNK = 1 << 20;

class Packed {
    chunks = [];
    size = 0;

    // Copy at once, before Wasm can reuse the slice or grow its memory.
    add(bytes) {
        for (let from = 0; from < bytes.length;) {
            const at = this.size % CHUNK;
            if (at === 0) this.chunks.push(new Uint8Array(CHUNK));
            const piece = bytes.subarray(from, from + CHUNK - at);
            this.chunks.at(-1).set(piece, at);
            from += piece.length;
            this.size += piece.length;
        }
    }

    // GPU writes come in multiples of four bytes.
    finish() {
        const rest = this.size % CHUNK;
        if (rest) this.chunks.push(this.chunks.pop().slice(0, Math.ceil(rest / 4) * 4));
        return {chunks: this.chunks, size: Math.ceil(this.size / 4) * 4};
    }
}

function halved({chunks, size}) {
    const narrow = new Packed();
    for (const chunk of chunks) narrow.add(new Uint8Array(new Uint16Array(new Uint32Array(chunk.buffer, 0, chunk.length / 4)).buffer));
    return narrow.finish();
}

// Positions include an exact packed tint. Only normals and small part numbers can be rounded.
function rounded(source, count) {
    const positions = new Float32Array(count * 6), normals = new Float16Array(positions.buffer);
    for (let n = 0; n < count; n++) {
        for (let i = 0; i < 4; i++) {
            positions[n * 6 + i] = source[n * 8 + i];
            normals[n * 12 + 8 + i] = source[n * 8 + 4 + i];
        }
    }
    return new Uint8Array(positions.buffer);
}

export function isCompact(phone) { return phone && typeof Float16Array === "function"; }

// `structs` is the generated layout.
export function packer(memory, phone, {Vertex, Instance}) {
    const compact = isCompact(phone);
    const vertices = new Packed(), indices = new Packed(), kept = new Packed();
    const meshes = [null], batches = [0];
    let vertexCount = 0, indexCount = 0, instanceCount = 0, narrow = phone;

    function upload(at, count, i, length) {
        const bytes = memory();
        vertices.add(compact ? rounded(new Float32Array(bytes, at, count * 8), count) : new Uint8Array(bytes, at, count * Vertex.bytes));
        // Indices are local to a mesh. A few maps contain a mesh too big for 16 bits.
        if (count > 65536) narrow = false;
        indices.add(new Uint8Array(bytes, i, length * 4));
        const id = meshes.push({base: vertexCount, first: indexCount, length}) - 1;
        vertexCount += count;
        indexCount += length;
        return id;
    }

    function keep(at, count) {
        kept.add(new Uint8Array(memory(), at, count * Instance.bytes));
        const id = batches.push(instanceCount) - 1;
        instanceCount += count;
        return id;
    }

    function finish() {
        const index = indices.finish();
        return {
            vertex: vertices.finish(), index: narrow ? halved(index) : index, kept: kept.finish(),
            narrow, meshes, batches, instanceCount,
        };
    }
    return {upload, keep, finish};
}
