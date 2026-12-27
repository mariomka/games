// The workers of assets.mjs. Whatever takes long happens here, away from the frames of the game.
import { build, painting } from "./assets.mjs";

self.onmessage = async ({data: {id, build: order, paint}}) => {
    try {
        if (order) {
            const made = build(order);
            const {vertex, index, kept} = made.geometry;
            const chunks = [vertex, index, kept].flatMap(({chunks}) => chunks.map(chunk => chunk.buffer));
            self.postMessage({id, made}, [made.words.buffer, ...chunks]);
        } else {
            const made = await painting(paint);
            self.postMessage({id, made}, [made]);
        }
    } catch (error) {
        self.postMessage({id, error: String(error?.message ?? error)});
    }
};
