// Run the fixture in a separate process so an expected failure never looks like a failed build.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTest } from "../test-published.mjs";

const [file, limit] = process.argv.slice(2);
if (file) {
    await runTest(file, Number(limit));
} else {
    const directory = mkdtempSync(join(tmpdir(), "published-test-"));
    function check(name, source, expected, timeout = 5000) {
        const path = join(directory, name + ".mjs");
        writeFileSync(path, source);
        const result = spawnSync(process.execPath, [import.meta.filename, path, String(timeout)], {
            encoding: "utf8", timeout: 12000, killSignal: "SIGKILL",
        });
        assert.ifError(result.error);
        assert.equal(result.status, expected ? 1 : 0, result.stderr);
        assert.ok(result.stdout.includes("Running " + path), result.stdout);
        if (expected) assert.ok(result.stderr.includes(path + " " + expected), result.stderr);
        else assert.ok(result.stdout.includes("Passed " + path), result.stdout);
    }
    try {
        check("passed", "", "");
        check("failed", "process.exitCode = 7;", "failed with exit code 7");
        check("stuck", "setTimeout(() => {}, 3000);", "timed out after 300 ms", 300);
    } finally {
        rmSync(directory, {recursive: true, force: true});
    }
    console.log("Published game tests report success, failure and timeout by file");
}
