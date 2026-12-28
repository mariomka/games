// Serve only the built files. The playable build stays on loopback.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

const address = "127.0.0.1";
const port = 18996;
const root = resolve("build/web");
// Only the scripts that the bundle put into the page may run inline.
async function inlineScripts() {
    const html = await readFile(join(root, "index.html"), "utf8");
    return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`).join(" ");
}
const types = {
    ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript",
    ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm",
    ".wgsl": "text/plain", ".txt": "text/plain", ".woff2": "font/woff2",
    ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
};

createServer(async (req, res) => {
    const allowed = req.headers.host === address + ":" + port || req.headers.host === "localhost:" + port;
    if (!allowed || !["GET", "HEAD"].includes(req.method)) return res.writeHead(403).end();
    const path = req.url.split("?")[0];
    const name = path.slice(1) + (path.endsWith("/") ? "index.html" : "");
    const type = types[extname(name)];
    if (!type || !/^[\w./-]+$/.test(name) || name.includes("..")) return res.writeHead(404).end();
    try {
        const file = join(root, name);
        const accepts = /\bbr\b/.test(req.headers["accept-encoding"]);
        const compressed = accepts && await stat(file + ".br").catch(() => null);
        const data = await readFile(compressed ? file + ".br" : file);
        res.setHeader("Content-Type", type);
        res.setHeader("Content-Length", data.length);
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
        res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        res.setHeader("Content-Security-Policy", `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' ${await inlineScripts()}; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`);
        const art = type === "image/webp" || type === "font/woff2";
        res.setHeader("Cache-Control", art ? "private, max-age=300" : "no-cache");
        res.setHeader("Vary", "Accept-Encoding");
        if (compressed) res.setHeader("Content-Encoding", "br");
        res.end(req.method === "HEAD" ? undefined : data);
    } catch {
        res.writeHead(404).end();
    }
}).listen(port, address, () => console.log("Serving", root, "at", "http://localhost:" + port + "/"));
