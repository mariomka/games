// Paper, lettering and the Mac icon. The physical board is modelled in Blood.
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('')
const rotate = (angle, body) => `<g transform="rotate(${angle})">${body}</g>`
const place = (x, y, body) => `<g transform="translate(${x} ${y})">${body}</g>`

function star(x, y, size, colour, rotation = 0) {
    return `<path transform="translate(${x} ${y}) rotate(${rotation}) scale(${size / 20})"
        d="M0 -20Q2 -2 16 0Q2 2 0 20Q-2 2 -16 0Q-2 -2 0 -20" fill="${colour}"/>`
}

const brass = `<linearGradient id="brass" x2=".28" y2="1">
    <stop stop-color="#fff5a2"/><stop offset=".18" stop-color="#f8b555"/>
    <stop offset=".36" stop-color="#d07a34"/><stop offset=".6" stop-color="#ffdc77"/>
    <stop offset=".88" stop-color="#bd642f"/><stop offset="1" stop-color="#f9b34d"/>
</linearGradient>`

// A ribbon rosette, a string of paper flags and a curl of ribbon suit any win, on any day.
function rosette(size) {
    return `<g transform="scale(${size / 60})">
        <path d="M-14 24L-36 92L-17 81L-3 98L8 30Z" fill="#c23c40" stroke="#542037" stroke-width="4" stroke-linejoin="round"/>
        <path d="M14 24L36 92L17 81L3 98L-8 30Z" fill="#e25a45" stroke="#542037" stroke-width="4" stroke-linejoin="round"/>
        ${repeat(14, i => rotate(i * 360 / 14, `<path d="M-13 -34Q0 -62 13 -34L6 0H-6Z" fill="${i % 2 ? '#ffd15c' : '#f6a93b'}" stroke="#542037" stroke-width="3.5" stroke-linejoin="round"/>`))}
        <circle r="35" fill="#c23c40" stroke="#542037" stroke-width="4"/>
        <circle r="27" fill="#fff5da"/>
        <path transform="scale(.235)" d="M0 -87L25 -28L88 -25L40 17L55 79L0 45L-55 79L-40 17L-88 -25L-25 -28Z" fill="#f6a93b" stroke="#542037" stroke-width="13" stroke-linejoin="round"/>
    </g>`
}

function flags() {
    const colours = ['#e25a45', '#ffcb52', '#4fb79d', '#6fb4ec', '#f08fb2', '#a884ea']
    const at = t => [t * 272 - 6, 53 + 74 * Math.sin(t * Math.PI) - 12 * t]
    const cord = repeat(21, i => `${i ? 'L' : 'M'}${at(i / 20).map(n => n.toFixed(1)).join(' ')}`)
    return repeat(6, i => {
        const [ax, ay] = at((i + .13) / 6), [bx, by] = at((i + .87) / 6)
        const [dx, dy] = [bx - ax, by - ay]
        const tip = [(ax + bx) / 2 - dy * 1.2, (ay + by) / 2 + dx * 1.2]
        return `<path d="M${ax} ${ay}L${bx} ${by}L${tip[0]} ${tip[1]}Z" fill="${colours[i]}" stroke="#542037" stroke-width="3.5" stroke-linejoin="round"/>`
    }) + `<path d="${cord}" stroke="#fff0c4" stroke-width="4.5" fill="none" stroke-linecap="round"/>`
}

function stationery() {
    return `<defs>
        <linearGradient id="card" x2=".14" y2="1">
            <stop stop-color="#fffcef"/><stop offset=".62" stop-color="#fff5da"/><stop offset="1" stop-color="#ffeac4"/>
        </linearGradient></defs>
        ${repeat(6, i => `<rect x="${40 - i}" y="${40 - i}" width="${950 + i * 2}" height="${783 + i * 2}" rx="51" fill="#331124" opacity=".14"/>`)}
        <rect x="33" y="24" width="955" height="790" rx="50" fill="#e1a34b" stroke="#542037" stroke-width="6" transform="rotate(-1.3 500 420)"/>
        <rect x="33" y="30" width="955" height="790" rx="50" fill="#d98449" stroke="#542037" stroke-width="6"/>
        <rect x="33" y="22" width="955" height="790" rx="50" fill="url(#card)" stroke="#542037" stroke-width="6"/>
        <rect x="46" y="35" width="929" height="764" rx="40" fill="none" stroke="#e8b167" stroke-width="2.5"/>
        <rect x="54" y="43" width="913" height="748" rx="35" fill="none" stroke="#e8b167" stroke-width="1.5" stroke-dasharray="4 7"/>
        ${[[66,56],[955,56],[66,778],[955,778]].map(([x,y])=>star(x,y,13,'#c57642')).join('')}`
}

// Rounded, hand-lettered title. Each letter gets its own angle and baseline.
function title() {
    const letters = [
        [29, 24, 8, 'M0 24V25M0 58V115'],
        [92, 24, -5, 'M4 3V96H56'],
        [204, 83, 4, 'M-1 -35C-43 -35 -44 36 -1 36C42 36 42 -35 -1 -35Z'],
        [307, 10, -5, 'M0 10V87Q0 112 26 104M-20 41H25'],
        [394, 78, -8, 'M-32 4H29C33 -42 -30 -48 -33 0Q-35 47 23 32'],
        [455, 44, 3, 'M0 72V8M1 43C3 1 61 -6 61 38V72'],
        [574, 80, -5, 'M30 -26V39C30 73 1 82 -25 70M29 2C29 -45 -31 -43 -31 2C-31 45 29 45 29 2Z'],
        [666, 75, 4, 'M-1 -35C-43 -35 -44 36 -1 36C42 36 42 -35 -1 -35Z'],
        [748, 12, 8, 'M0 0V64M0 97V98'],
    ]
    const outline = (stroke, width, offset) => `<g fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" transform="translate(0 ${offset})">
        ${letters.map(([x, y, angle, d]) => place(x + (x < 300 ? -12 : 12), y, rotate(angle, `<path d="${d}"/>`))).join('')}</g>`
    return `<defs>${brass}</defs>
        <g transform="translate(64 20)">
            ${outline('#712438', 51, 8)}
            ${outline('#f5a538', 47, 6)}
            ${outline('#582036', 44, 0)}
            ${outline('#ffdf72', 28, 0)}
            ${outline('#fff7ca', 23, -2)}
        </g>
        ${star(23, 66, 22, '#eb8d40', 8)}${star(40, 25, 13, '#d24840', -6)}
        ${star(860, 104, 22, '#f4ab35', 7)}${star(877, 53, 14, '#d04845', 20)}
        <path d="M288 16L300 28M314 7L319 24M342 6L339 18" stroke="#eb8d40" stroke-width="7" stroke-linecap="round"/>
        <path d="M116 170Q286 146 490 170Q322 158 145 185Z" fill="#d4503d"/>`
}

function celebration() {
    const side = `${flags()}${place(66, 176, rotate(-9, rosette(47)))}
        ${star(171, 186, 21, '#f4ae29', 10)}${star(214, 158, 12, '#e25a45', -8)}`
    return side + `<g transform="translate(840 0) scale(-1 1)">${side}</g>`
}

// A phone and a web app cut the square to their own shape. Only the Mac icon brings a frame.
export function icon(isSquare = false) {
    const corners = [[-104,-104],[104,-104],[-104,104],[104,104]]
    const pips = corners.map(([x,y])=>place(x, y, `<circle r="40" fill="#6a2436"/>
        <circle cy="-3" r="34" fill="#3c182d"/><path d="M-23 13 Q0 44 24 11" fill="#803f45"/>`)).join('')
    return `<defs>${brass}
        <radialGradient id="red" cx=".40" cy=".29" r=".72"><stop stop-color="#df5b39"/><stop offset="1" stop-color="#6b1b31"/></radialGradient>
        <linearGradient id="cream" x2="0" y2="1"><stop stop-color="#fffef0"/><stop offset="1" stop-color="#ffe2a8"/></linearGradient>
    </defs>
    ${isSquare ? '<rect width="1024" height="1024" fill="url(#red)"/>' : `<rect x="96" y="107" width="832" height="832" rx="191" fill="#451425"/>
    <rect x="96" y="89" width="832" height="832" rx="191" fill="url(#brass)"/>
    <rect x="115" y="108" width="794" height="794" rx="177" fill="url(#red)" stroke="#681b30" stroke-width="8"/>
    <rect x="137" y="130" width="750" height="750" rx="158" fill="none" stroke="#fdd773" stroke-width="6" stroke-dasharray="14 12"/>`}
    ${place(511, 489, rotate(-14, `
        <rect x="-233" y="-188" width="466" height="466" rx="99" fill="#d78a42" stroke="#43162f" stroke-width="22"/>
        <rect x="-233" y="-233" width="466" height="466" rx="99" fill="url(#cream)" stroke="#43162f" stroke-width="22"/>
        ${pips}
        <path d="M0 -87L25 -28L88 -25L40 17L55 79L0 45L-55 79L-40 17L-88 -25L-25 -28Z" fill="url(#brass)" stroke="#712238" stroke-width="14" stroke-linejoin="round"/>
    `))}
    ${star(238, 290, 78, '#ffdb66', -8)}${star(329, 216, 39, '#ffffad', 7)}
    ${star(789, 706, 91, '#ffdb66', 6)}${star(696, 797, 39, '#ffffad', -8)}`
}

export function bakeTable(draw) {
    draw('card', 1024, 840, stationery(), 1024)
    draw('title', 900, 210, title(), 1350)
    draw('celebration', 840, 270, celebration(), 840)
    draw('icon', 1024, 1024, icon(), 1024)
}
