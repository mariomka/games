import { run } from "./loop.mjs";

// ?demo watches one scripted toy play and ?demo=2 both. ?level=3 begins there. Neither touches what is saved, or needs to.
const asked = new URLSearchParams(location.search);
const demo = asked.has("demo") ? Number(asked.get("demo")) === 2 ? 2 : 1 : 0;
const level = Math.trunc(Number(asked.get("level"))) || 0;
run({hasTablets: true, demo, level: level >= 1 && level <= 6 ? level - 1 : -1});
