// Serve only the built files. The playable build stays on loopback.
import { createServer } from "node:http";
import { isIPv4 } from "node:net";
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve } from "node:path";

const report = process.argv[2] === "--report";
const address = report ? process.env.REPORT_ADDRESS : "127.0.0.1";
if (report) {
    const [first, second] = (address ?? "").split(".").map(Number);
    if (!isIPv4(address ?? "") || first !== 100 || second < 64 || second > 127) {
        throw Error("Set REPORT_ADDRESS to the Tailscale IPv4 address of this Mac");
    }
}
const port = report ? 18997 : 18996;
const root = resolve(report ? "build/report" : "build/web");
const types = {
    ".html": "text/html; charset=utf-8", ".css": "text/css", ".mjs": "text/javascript",
    ".js": "text/javascript", ".json": "application/json", ".wasm": "application/wasm",
    ".wgsl": "text/plain", ".txt": "text/plain", ".woff2": "font/woff2",
    ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".csv": "text/csv",
};

createServer(async (req, res) => {
    const allowed = req.headers.host === address + ":" + port || (!report && req.headers.host === "localhost:" + port);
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
        if (!report) {
            res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
            res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        }
        res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
        const art = type === "image/webp" || type === "font/woff2";
        res.setHeader("Cache-Control", art ? "private, max-age=300" : "no-cache");
        res.setHeader("Vary", "Accept-Encoding");
        if (compressed) res.setHeader("Content-Encoding", "br");
        res.end(req.method === "HEAD" ? undefined : data);
    } catch {
        res.writeHead(404).end();
    }
}).listen(port, address, () => console.log("Serving", root, "at", "http://" + (report ? address : "localhost") + ":" + port + "/"));
