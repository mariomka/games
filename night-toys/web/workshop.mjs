// The worker of maker.mjs.
import { make } from "./maker.mjs";

self.onmessage = ({data: {id, ...order}}) => {
    try {
        const made = make(order);
        const pieces = order.what === "meshes" ? [made.vertex, made.index, made.kept].flatMap(({chunks}) => chunks) : made;
        self.postMessage({id, made}, pieces.map(piece => piece.buffer));
    } catch (error) {
        self.postMessage({id, error: String(error?.message ?? error)});
    }
};
