// Serve only the built files. The playable build stays on loopback, unless somebody asks for another address:
// node engine/web/tools/serve.mjs [--root build/web] [--port 18996] [--address 127.0.0.1] [--name NAME]
// NAME is what browsers call this machine when something in front of it, such as an HTTPS proxy, passes their requests on.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { brotliDecompressSync } from "node:zlib";

const {values: {root: folder, port: wanted, address, name: alias}} = parseArgs({options: {
    root: {type: "string", default: "build/web"}, port: {type: "string", default: "18996"},
    address: {type: "string", default: "127.0.0.1"}, name: {type: "string"},
}});
const port = Number(wanted);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Choose a port from 1 to 65535");
const root = resolve(folder);
const hosts = [address + ":" + port, "localhost:" + port];
if (alias) hosts.push(alias);
// Each game and the home page have their own inline scripts.
function inlineScripts(data, compressed) {
    const html = (compressed ? brotliDecompressSync(data) : data).toString("utf8");
    return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
        .map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`).join(" ");
}
const types = {
    ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript",
    ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm",
    ".wgsl": "text/plain", ".txt": "text/plain", ".woff2": "font/woff2", ".tsv": "text/tab-separated-values",
    ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
    ".webmanifest": "application/manifest+json",
};

createServer(async (req, res) => {
    if (!hosts.includes(req.headers.host) || !["GET", "HEAD"].includes(req.method)) return res.writeHead(403).end();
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
        const scripts = type === types[".html"] ? inlineScripts(data, compressed) : "";
        res.setHeader("Content-Security-Policy", `default-src 'self'; img-src 'self' data:; script-src 'self' 'wasm-unsafe-eval' ${scripts}; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`);
        const art = type === "image/webp" || type === "font/woff2";
        res.setHeader("Cache-Control", art ? "private, max-age=300" : "no-cache");
        res.setHeader("Vary", "Accept-Encoding");
        if (compressed) res.setHeader("Content-Encoding", "br");
        res.end(req.method === "HEAD" ? undefined : data);
    } catch {
        res.writeHead(404).end();
    }
}).listen(port, address, () => console.log("Serving", root, "at", "http://" + (address === "127.0.0.1" ? "localhost" : address) + ":" + port + "/"));
