// The same offline SVG renderer as the lettering in sky-post. Play only needs the PNGs.
import { bakeTable } from './table.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const output = 'quiz-night/art'
function draw(name, width, height, body, pixels) {
    const input = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
        width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
    execFileSync('rsvg-convert', ['-w', String(pixels), '-o', `${output}/${name}.png`], { input })
}

const toys = ['bear', 'robot', 'lamb', 'dragon', 'duck', 'penguin', 'mouse', 'octopus']
for (const [index, toy] of toys.entries()) {
    const face = readFileSync(`build/portraits/${index}.png`, 'base64')
    draw(toy, 256, 256, `
        <defs>
          <clipPath id="counter"><circle cx="128" cy="128" r="127"/></clipPath>
          <linearGradient id="glaze" x2="0" y2="1">
            <stop stop-color="#fff5c3" stop-opacity=".45"/>
            <stop offset=".23" stop-color="#fff9df" stop-opacity="0"/>
            <stop offset=".78" stop-color="#40132e" stop-opacity="0"/>
            <stop offset="1" stop-color="#461128" stop-opacity=".42"/>
          </linearGradient>
        </defs>
        <image xlink:href="data:image/png;base64,${face}" width="256" height="256" clip-path="url(#counter)"/>
        <circle cx="128" cy="128" r="124" fill="url(#glaze)" stroke="#fffbdd" stroke-width="6"/>
        <path d="M37 54A116 116 0 0 1 159 16" stroke="white" opacity=".65" stroke-width="5" stroke-linecap="round" fill="none"/> `, 256)
}

// Strong silhouettes survive the small spaces on the wheel.
const ink = '#382238'
const paper = '#fff6db'
const symbols = {
    geography: `<circle cx="48" cy="48" r="38" fill="#fcffeb"/>
        <path d="M11 48H85M47 11C23 31 23 65 47 85M49 11C73 31 73 65 49 85M18 26Q48 40 78 26M18 70Q48 56 78 70" stroke-width="5.6"/>`,
    history: `<path fill="${paper}" d="M8 32L48 10L88 32V37H8Z"/>
        <path d="M13 78H83M7 86H89M20 45V69M39 45V69M57 45V69M76 45V69" stroke-width="8"/>
        <circle cx="48" cy="26" r="4" fill="${ink}" stroke="none"/>`,
    science: `<path d="M41 78C8 88 1 48 14 29C28 13 54 20 83 7C89 45 82 75 55 79Z" fill="${paper}"/>
        <path d="M13 87Q30 60 65 33M30 65L33 41M42 54L62 55" stroke-width="7"/>`,
    arts: `<path fill="${paper}" d="M8 18Q31 13 48 27Q65 13 88 18V74Q66 68 48 82Q30 68 8 74Z"/>
        <path d="M48 27V80M19 35L35 39M19 48L35 52M61 39L77 35M61 52L77 48" stroke-width="5.7"/>`,
    screen: `<path d="M10 39H86V80Q86 85 81 85H15Q10 85 10 80Z" fill="${ink}"/>
        <path d="M8 23L80 7L84 23L12 39Z" fill="${paper}"/>
        <path d="M21 21L33 33M43 16L55 28M65 11L76 23"/>
        <path d="M40 48L63 62L40 76Z" stroke="${paper}" fill="${paper}" stroke-width="3"/>`,
    sports: `<circle cx="48" cy="48" r="39" fill="${paper}"/>
        <path d="M48 29L67 43L60 63H36L29 43Z M48 9L62 17L48 22L34 17Z M11 38L22 30L22 47L10 52Z M85 38L74 30L74 47L86 52Z M22 76L26 66L40 74L39 85Z M74 76L70 66L56 74L57 85Z" stroke-width="2" fill="${ink}"/>
        <path d="M48 17V34M61 44L78 39M35 44L18 39M39 59L29 74M57 59L67 74" stroke-width="5"/>`,
    choice: `<path d="M48 5L59 34L90 35L65 54L74 85L48 67L22 85L31 54L6 35L37 34Z" fill="#ffcc47"/>`,
}
for (const [name, shape] of Object.entries(symbols)) {
    draw(name, 96, 96, `<g stroke="${ink}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none">${shape}</g>`, 160)
}

bakeTable(draw)
