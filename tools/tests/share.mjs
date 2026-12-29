// Check the actual release, including the files a crawler or a phone will fetch without running the game.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

function png(file, size, opaque = false) {
    const data = readFileSync(file);
    assert.equal(data.toString("hex", 0, 8), "89504e470d0a1a0a", file);
    assert.equal(data.toString("ascii", 12, 16), "IHDR", file);
    assert.equal(data.readUInt32BE(16), size, file);
    assert.equal(data.readUInt32BE(20), size, file);
    if (opaque) assert.equal(data[25], 2, file + " must be RGB");
    for (let at = 8; at + 12 <= data.length; at += 12 + data.readUInt32BE(at)) {
        const chunk = data.toString("ascii", at + 4, at + 8);
        if (chunk === "IDAT") return;
        if (opaque) assert.notEqual(chunk, "tRNS", file + " has transparency");
    }
    assert.fail("Missing PNG data in " + file);
}

// Skip metadata and tables until the JPEG's baseline or progressive frame header.
function preview(file) {
    const data = readFileSync(file);
    assert.equal(data.readUInt16BE(0), 0xffd8, file);
    for (let at = 2; at + 9 < data.length; at += 2 + data.readUInt16BE(at + 2)) {
        const marker = data.readUInt16BE(at);
        if (marker === 0xffda) break;
        if (marker !== 0xffc0 && marker !== 0xffc2) continue;
        assert.equal(data.readUInt16BE(at + 7), 1200, file);
        assert.equal(data.readUInt16BE(at + 5), 630, file);
        return;
    }
    assert.fail("Missing JPEG frame in " + file);
}

export function checkPage(directory, page, release) {
    const html = readFileSync(join(directory, "index.html"), "utf8");
    const head = html.split("</head>")[0];
    const unescape = value => value.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    const tags = kind => [...head.matchAll(new RegExp("<" + kind + " ([^>]+)>", "g"))]
        .map(([, tag]) => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, unescape(value)])));
    const metadata = tags("meta"), links = tags("link");
    const root = release ? new URL(release + "/", page) : page;
    function asset(url) {
        assert.ok(url.href.startsWith(root.href), url.href + " outside " + root.href);
        return join(directory, url.pathname.slice(page.pathname.length));
    }
    function meta(name) {
        const matches = metadata.filter(tag => (name.startsWith("og:") ? tag.property : tag.name) === name);
        assert.equal(matches.length, 1, page + " needs one " + name);
        const value = matches[0].content?.trim();
        assert.ok(value, page + " has empty " + name);
        return value;
    }
    function link(rel, size) {
        const match = links.find(tag => tag.rel === rel && (!size || tag.sizes === size + "x" + size));
        assert.ok(match?.href, page + " needs " + rel + " " + (size ?? ""));
        return new URL(match.href, page);
    }

    assert.ok(head.match(/<title>([^<]+)<\/title>/)?.[1].trim(), page + " needs a title");
    assert.equal(meta("og:type"), "website");
    assert.equal(meta("og:locale"), "es_ES");
    assert.equal(meta("og:url"), page.href);
    assert.equal(meta("og:description"), meta("description"));
    assert.equal(meta("og:image:width"), "1200");
    assert.equal(meta("og:image:height"), "630");
    assert.equal(meta("twitter:card"), "summary_large_image");
    for (const field of ["title", "description", "image", "image:alt"]) {
        assert.equal(meta("twitter:" + field), meta("og:" + field), page + " " + field);
    }
    preview(asset(new URL(meta("og:image"))));
    for (const size of [16, 32]) png(asset(link("icon", size)), size);
    png(asset(link("apple-touch-icon", 180)), 180, true);
    if (!release) return;

    const url = link("manifest");
    const manifest = JSON.parse(readFileSync(asset(url), "utf8"));
    assert.equal(manifest.name, meta("og:title"));
    assert.equal(new URL(manifest.start_url, url).href, page.href);
    assert.equal(new URL(manifest.scope, url).href, page.href);
    assert.equal(manifest.display, "fullscreen");
    assert.equal(manifest.orientation, "landscape");
    for (const [size, purpose] of [[192, "any"], [512, "any"], [512, "maskable"]]) {
        const icon = manifest.icons.find(icon => icon.sizes === size + "x" + size && (icon.purpose ?? "any") === purpose);
        assert.equal(icon?.type, "image/png", page + " needs a " + size + " px " + purpose + " icon");
        png(asset(new URL(icon.src, url)), size, purpose === "maskable");
    }
}
