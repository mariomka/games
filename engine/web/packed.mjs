// A single vertex/index pair lets the host issue an entire pass without rebinding per mesh.
// Copy each slice before the game can reuse it or grow Wasm memory.
export class Packed {
    pieces = [];
    size = 0;

    add(bytes, start, length, stride) {
        const first = this.size / stride;
        this.pieces.push(new Uint8Array(bytes, start, length * stride).slice());
        this.size += length * stride;
        return first;
    }

    // Positions include an exact packed tint. Only normals and small part numbers can be rounded.
    compact(bytes, start, count) {
        const first = this.size / 24;
        const source = new Float32Array(bytes, start, count * 8);
        const piece = new Uint8Array(count * 24);
        const positions = new Float32Array(piece.buffer), normals = new Float16Array(piece.buffer);
        for (let n = 0; n < count; n++) {
            for (let i = 0; i < 4; i++) {
                positions[n * 6 + i] = source[n * 8 + i];
                normals[n * 12 + 8 + i] = source[n * 8 + 4 + i];
            }
        }
        this.pieces.push(piece);
        this.size += piece.byteLength;
        return first;
    }

    upload(device, usage, extra = 0, narrow = false) {
        const size = narrow ? Math.ceil(this.size / 8) * 4 : this.size + extra;
        const buffer = device.createBuffer({size, usage, mappedAtCreation: true});
        const data = narrow ? new Uint16Array(buffer.getMappedRange()) : new Uint8Array(buffer.getMappedRange());
        let offset = 0;
        for (const piece of this.pieces) {
            const values = narrow ? new Uint32Array(piece.buffer) : piece;
            data.set(values, offset);
            offset += values.length;
        }
        buffer.unmap();
        this.pieces.length = 0;
        return buffer;
    }
}
