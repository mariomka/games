// Runs the tests of the games on the site, with the Wasm that `just pages` has just built.
import { execFileSync } from "node:child_process";
import { published } from "./games.mjs";

for (const test of published.flatMap(({tests}) => tests)) execFileSync("node", [test], {stdio: "inherit"});
