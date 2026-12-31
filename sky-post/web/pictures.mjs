// The terrain shaders read these seven consecutive layers. Other layers belong to one chapter.
const ground = ["grass", "dirt", "rock", "wood", "path-stone", "plaster", "roof"];
const islands = ["cloud-wake", "water-foam", "title-bank", "title-isles", "cave-rock", "hollow-niches", "leaf-platform"];
const leaves = [
    "grass-blades", "leaf-cluster", "flower-daisy", "flower-buttercup", "flower-poppy",
    "flower-lupine", "flower-cornflower", "flower-wild-rose", "flower-lily", "flower-lily-of-the-valley",
    "leaf-fern", "leaf-heart",
];
const flecks = ["glints", "petals", "dust"];
const world = new Set([...ground, ...islands, ...leaves, ...flecks, "cloud-puffs", "ivy", "harbour-storm"]);

export function isWorld(name) {
    return world.has(name) || name.startsWith("stamp-");
}

// Make the phone layers at build time so decoders never expand the large originals.
export function phoneLayer(name) {
    if (!isWorld(name)) return;
    if (name === "harbour-storm") return [1536, 0];
    const small = leaves.includes(name) || flecks.includes(name) || name.startsWith("stamp-");
    const side = small ? 256 : 512;
    return [side, side];
}

// One list for making and requesting the small prints used in map_cards.blood.
const fronts = new Set(["sack", "ladder", "harbour", "attic", "forest", "sea", "moon", "circus",
    "sorting", "mine", "volcano"].map(name => "story-" + name));
const clues = new Set(["winter-3", "storm-5", "roofs-4-tram", "desert-2", "forest-1", "sea-3", "moon-3", "circus-3",
    "sorting-4", "mine-2", "volcano-1"].map(name => "letter-" + name));

// A painting made for the album has no full-size scene in the browser.
export function isAlbumOnly(name) {
    return name.startsWith("postcard-");
}

export function mapPrintWidth(name) {
    if (fronts.has(name) || isAlbumOnly(name)) return 384;
    if (clues.has(name)) return 240;
    if (name.startsWith("mark-")) return 128;
    if (name === "letter-mount") return 320;
    if (name === "icon-letters" || name === "icon-album") return 64;
}

// The last id before page pictures keeps the harbour at its original 3:1 aspect in memory.
export const panoramaId = 511;

export function catalogue(map) {
    const large = ground.slice(), small = flecks.slice();
    const plants = map === "islands" || map === "forest" || map === "storm";
    if (map === "islands") large.push(...islands);
    const panorama = map === "storm" ? "harbour-storm" : null;
    if (plants) {
        large.push("ivy");
        small.push(...leaves);
    }
    if (map === "winter") small.push("leaf-cluster");
    if (map !== "sea" && map !== "moon") large.push("cloud-puffs");
    const names = new Map([...large, ...small].map((name, i) => [name, i + 1]));
    if (panorama) names.set(panorama, panoramaId);
    const pages = new Map();
    function register(path, scene) {
        const name = path.slice("sky-post/art/".length, -4);
        const known = names.get(name);
        if (known) return known;
        const stamp = map === "islands" ? /^stamp-\d/.test(name) : name.startsWith("stamp-" + map + "-");
        if (scene && !isWorld(name)) throw Error("Unknown painting " + name);
        // Only this map's stamps appear in the world. The album can still request any other stamp.
        const id = stamp ? large.length + small.push(name) : 512 + pages.size;
        names.set(name, id);
        pages.set(id, name);
        return id;
    }
    return {map, large, small, pages, panorama, register};
}
