// A separate headless Chrome with a disposable profile. The DevTools pipe belongs to this process
// and opens no network port.
import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Chrome can read a live controller even in a headless tab with a disposable profile.
export async function ignoreGamepads(tab) {
    await tab("Page.addScriptToEvaluateOnNewDocument", {source:
        "Object.defineProperty(navigator, 'getGamepads', {configurable: true, value: () => []})"});
}

export async function withChrome(run) {
    const executable = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
    const profile = mkdtempSync(join(tmpdir(), "games-"));
    const browser = spawn(executable, [
        "--headless=new", "--enable-gpu", "--mute-audio", "--remote-debugging-pipe",
        "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check",
        "--disable-background-networking", "--disable-sync", "--disable-extensions",
        "--disable-component-update", "--use-mock-keychain", "--password-store=basic", "about:blank",
    ], {stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"]});

    let serial = 0, stream = "";
    const pending = new Map();
    const events = new EventEmitter();
    const closed = once(browser, "close");
    browser.on("error", fail);
    browser.stdio[3].on("error", fail);
    browser.on("exit", () => fail(Error("Chrome closed")));
    function fail(error) {
        for (const item of pending.values()) item.reject(error);
        pending.clear();
    }

    browser.stdio[4].setEncoding("utf8").on("data", chunk => {
        stream += chunk;
        let end;
        while ((end = stream.indexOf("\0")) !== -1) {
            const message = JSON.parse(stream.slice(0, end));
            stream = stream.slice(end + 1);
            if (message.method) events.emit(message.method, message.params);
            const item = pending.get(message.id);
            if (!item) continue;
            pending.delete(message.id);
            clearTimeout(item.timer);
            if (message.error) item.reject(Error(message.error.message));
            else item.resolve(message.result);
        }
    });

    function send(method, params = {}, sessionId) {
        return new Promise((resolve, reject) => {
            const id = ++serial;
            const timer = setTimeout(() => reject(Error("Timed out in " + method)), 90000);
            timer.unref();
            pending.set(id, {resolve, reject, timer});
            browser.stdio[3].write(JSON.stringify({id, method, params, sessionId}) + "\0");
        });
    }

    try {
        await once(browser, "spawn");
        const {targetInfos} = await send("Target.getTargets");
        const {targetId} = targetInfos.find(target => target.type === "page");
        const {sessionId} = await send("Target.attachToTarget", {targetId, flatten: true});
        const tab = (method, params) => send(method, params, sessionId);
        async function evaluate(fn, ...args) {
            const {result, exceptionDetails} = await tab("Runtime.evaluate", {
                expression: "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")", awaitPromise: true, returnByValue: true,
            });
            if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
            return result.value;
        }
        async function open(url) {
            await tab("Page.enable");
            const loaded = once(events, "Page.loadEventFired", {signal: AbortSignal.timeout(15000)});
            const {errorText} = await tab("Page.navigate", {url});
            if (errorText) throw Error("Serve the build first. " + errorText);
            await loaded;
        }
        return await run({send, tab, evaluate, open, events});
    } finally {
        if (browser.pid && browser.exitCode === null && !browser.signalCode) {
            const timeout = setTimeout(() => browser.kill("SIGTERM"), 4000);
            await send("Browser.close").catch(() => {});
            await closed.catch(() => {});
            clearTimeout(timeout);
        }
        await closed.catch(() => {});
        rmSync(profile, {recursive: true, force: true, maxRetries: 3});
    }
}
