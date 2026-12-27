import { bundle } from "../../engine/web/tools/bundle.mjs";
import { panoramaId } from "./pictures.mjs";

bundle(import.meta.dirname, [
    "index.html", "share.jpg", "main.mjs", "game.mjs", "pictures.mjs", "assets.mjs",
    "chapter.mjs", "workshop.mjs",
], panoramaId);
