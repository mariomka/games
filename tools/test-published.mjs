// Runs the tests of the games on the site, with the Wasm that `just pages` has just built.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { published } from "./games.mjs";

export async function runTest(test, limit = 90_000) {
    console.log("Running", test);
    const start = performance.now();
    // Ask Node for the stuck stack first. A blocked native call might never handle the interrupt.
    const child = spawn(process.execPath, ["--trace-sigint", test], {
        stdio: "inherit", timeout: limit + 5000, killSignal: "SIGKILL",
    });
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        console.error(test, "timed out after", limit, "ms");
        child.kill("SIGINT");
    }, limit);
    try {
        const [code, signal] = await once(child, "exit");
        if (timedOut) throw Error(test + " timed out after " + limit + " ms");
        if (code !== 0) throw Error(test + " failed with " + (signal ?? "exit code " + code));
        console.log("Passed", test, "in", Math.round(performance.now() - start), "ms");
    } finally {
        clearTimeout(timer);
    }
}

if (import.meta.main) {
    for (const test of published.flatMap(({tests}) => tests)) await runTest(test);
}
