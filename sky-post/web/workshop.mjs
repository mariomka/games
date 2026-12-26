// The worker of assets.mjs. Whatever takes long happens here, away from the frames of the game.
import { painting } from "./assets.mjs";
import { buildChapter } from "./chapter.mjs";
import * as structs from "./layout.mjs";
import { packer } from "./packed.mjs";

self.onmessage = async ({data: {id, build, paint}}) => {
    try {
        if (build) {
            const made = buildChapter(build.module, build.map, memory => packer(memory, build.phone, structs));
            const {vertex, index, kept} = made.geometry;
            const chunks = [vertex, index, kept].flatMap(({chunks}) => chunks.map(chunk => chunk.buffer));
            self.postMessage({id, made}, [made.words.buffer, ...chunks]);
        } else {
            const made = await painting(paint.name, paint.size, paint.phone);
            self.postMessage({id, made}, [made]);
        }
    } catch (error) {
        self.postMessage({id, error: error.message});
    }
};
