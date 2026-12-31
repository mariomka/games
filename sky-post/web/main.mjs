import { run } from "./loop.mjs";

const demo = new URLSearchParams(location.search).get("demo");
const mode = demo === null ? 0 : demo === "pia" ? 2 : demo === "olmo" ? 3 : 1;
// `page` comes from speak.js.
run({mode, speak: page.speak, choice: page.choice, hasTablets: true});
