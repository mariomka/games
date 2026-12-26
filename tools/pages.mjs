import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildGame } from "../engine/web/tools/pages.mjs";

const games = [{
    folder: "sky-post",
    recipe: "web",
    title: "Correo del cielo",
    line: "Ayuda a Pía y Olmo a repartir seis cartas con cien años de retraso.",
    players: "1 o 2 jugadores",
    controls: "Teclado, mando o pantalla táctil",
    cover: "story-ladder",
}];

function home(games, font, icon) {
    const template = readFileSync(new URL("./home.html", import.meta.url), "utf8");
    const escape = value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
    return template.replace("{{font}}", font).replace("{{icon}}", icon)
        .replace(/<!-- game -->([\s\S]*?)<!-- end -->/, (_, card) =>
            games.map(game => card.replace(/{{(\w+)}}/g, (_, field) => escape(game[field]))).join(""));
}

const base = new URL(process.env.SITE_URL ?? "https://mariomka.github.io/games/");
if (base.protocol !== "https:" || !base.pathname.endsWith("/") || base.search || base.hash || base.username || base.password) {
    throw Error("SITE_URL must be an HTTPS directory ending in /");
}

// Use stable names on the home page so even an older copy can open the latest game.
mkdirSync("build", {recursive: true});
const staging = mkdtempSync("build/pages-");
try {
    const cards = games.map(game => {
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
    const html = home(cards, "nunito.woff2?" + first.release, "icon.webp?" + first.release);
    writeFileSync(join(staging, "index.html"), html);
    const files = readdirSync(staging, {recursive: true, withFileTypes: true}).filter(file => file.isFile());
    const bytes = files.reduce((total, file) => total + statSync(join(file.parentPath, file.name)).size, 0);
    rmSync("build/pages", {recursive: true, force: true});
    renameSync(staging, "build/pages");
    console.log("Prepared build/pages", files.length, "files,", bytes, "bytes");
} finally {
    rmSync(staging, {recursive: true, force: true});
}
