// The paintings of the game under the same paths as on the Mac. Those in the scene are layers of the
// two texture arrays, numbered from 1. Those on pages alone follow from 512, like the ones of the other games.
const folder = "quiz-night/art/";
const large = ["sky-post/art/wood.png"];
const small = ["geography", "history", "science", "arts", "screen", "sports", "choice"].map(name => folder + name + ".png");
const pages = ["bear", "robot", "lamb", "dragon", "duck", "penguin", "mouse", "octopus", "card", "title", "celebration"]
    .map(name => folder + name + ".png");

export const layers = {large, small};
export const paintings = new Map([...large, ...small].map((path, n) => [path, n + 1]).concat(pages.map((path, n) => [path, 512 + n])));
export const fileOf = path => path.split("/").at(-1).slice(0, -4) + ".webp";
