import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildGame } from "../engine/web/tools/pages.mjs";
import { games, languages, published } from "./games.mjs";
import { home } from "./home.mjs";

// SITE_ALL=1 also builds the games that are not published, to look at the whole site on this machine.
const chosen = process.env.SITE_ALL ? games : published;
const base = new URL(process.env.SITE_URL ?? "https://mariomka.github.io/games/");
if (base.protocol !== "https:" || !base.pathname.endsWith("/") || base.search || base.hash || base.username || base.password) {
    throw Error("SITE_URL must be an HTTPS directory ending in /");
}

// Use stable names on the home page so even an older copy can open the latest game.
mkdirSync("build", {recursive: true});
const staging = mkdtempSync("build/pages-");
try {
    const cards = chosen.map(game => {
        const href = game.folder + "/";
        const directory = join(staging, game.folder);
        const release = buildGame(game.recipe, directory, new URL(href, base));
        execFileSync("cwebp", ["-quiet", "-m", "5", "-q", "85", "-resize", "1080", "0",
            join(game.folder, "art", game.cover + ".png"), "-o", join(directory, "cover.webp")]);
        return {...game, href, release, cover: href + "cover.webp?" + release};
    });
    const first = cards[0];
    const resources = join(staging, first.folder, first.release);
    for (const file of ["nunito.woff2", "nunito-OFL.txt"]) {
        copyFileSync(join(resources, "fonts", file), join(staging, file));
    }
    copyFileSync(join(resources, "art/icon-play.webp"), join(staging, "icon.webp"));
    const html = home(languages, cards, "nunito.woff2?" + first.release, "icon.webp?" + first.release);
    writeFileSync(join(staging, "index.html"), html);
    const files = readdirSync(staging, {recursive: true, withFileTypes: true}).filter(file => file.isFile());
    const bytes = files.reduce((total, file) => total + statSync(join(file.parentPath, file.name)).size, 0);
    rmSync("build/pages", {recursive: true, force: true});
    renameSync(staging, "build/pages");
    console.log("Prepared build/pages", files.length, "files,", bytes, "bytes");
} finally {
    rmSync(staging, {recursive: true, force: true});
}
