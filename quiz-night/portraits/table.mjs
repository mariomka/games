// The gilded wheel and the light around it sit on the painted wood from Correo del cielo.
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

function firework(size, colour, core) {
    return `<g transform="scale(${size / 60})">
        ${repeat(12, i => rotate(i * 30, `<path d="M0 -17Q1 -32 -3 -48" stroke="${colour}" stroke-width="${i % 3 ? 3 : 5}" stroke-linecap="round" fill="none"/>
            <circle r="2.5" cy="-56" cx="-5" fill="${core}"/>
            <path d="M4 -16L7 -32" stroke="${core}" stroke-linecap="round" stroke-width="2.5"/>`))}
        ${star(0, 0, 12, core)}
    </g>`
}

function wheel() {
    const rim = repeat(96, i => rotate(i * 3.75, i % 4 === 2 ?
        `<circle cy="-390" r="5" fill="#7e3433" stroke="#ffe590" stroke-width="1.5"/><circle cy="-391" r="2.6" fill="#ffda76"/>` :
        `<path d="M0 -395V-386" stroke="#edab58" stroke-width="2"/>`))
    const sector = `<path d="M0 -53V-346" stroke="#471329" stroke-width="23"/>
        <path d="M0 -53V-346" stroke="#e59c48" stroke-width="17"/>
        <path d="M0 -53V-346" stroke="#ffda7d" stroke-width="5"/>
        <g transform="rotate(30)" opacity=".64">
            ${place(0, -213, firework(62, '#d98150', '#f6b95b'))}
            ${star(-63, -246, 13, '#ffc65e', -12)}${star(58, -176, 12, '#ffc65e', 14)}
            ${star(-31, -143, 8, '#eb9359', 11)}${star(66, -248, 8, '#ef9352')}
            ${star(-54, -182, 6, '#ffc65e')}${star(15, -122, 8, '#f4a858')}
            <path d="M-14 -100Q0 -88 14 -100M-30 -108Q0 -84 30 -108" fill="none" stroke="#c26946" stroke-width="2"/>
        </g>`
    return `<defs>${brass}
        <radialGradient id="felt" cx=".40" cy=".29" r=".72">
            <stop stop-color="#ac4444"/><stop offset=".76" stop-color="#912e3a"/><stop offset="1" stop-color="#671a2b"/>
        </radialGradient>
        <linearGradient id="stain" x2="0" y2="1">
            <stop stop-color="#7e3030"/><stop offset="1" stop-color="#501426"/>
        </linearGradient>
        <pattern id="felt-weave" width="6" height="6" patternUnits="userSpaceOnUse">
            <path d="M0 0L6 6M-1 5L1 7M5 -1L7 1" stroke="#451b26" stroke-width="1" opacity=".14"/>
        </pattern></defs>
        <g transform="translate(425 425)">
            ${repeat(7, i => `<circle cy="11" r="${408 + i}" fill="#240e20" opacity=".075"/>`)}
            <circle cy="8" r="406" fill="#60222c" stroke="#3b1226" stroke-width="4"/>
            <circle r="404" fill="url(#brass)" stroke="#592031" stroke-width="4"/>
            <circle r="397" fill="url(#stain)" stroke="#fff4af" stroke-width="2"/>
            ${rim}
            <circle r="382" fill="none" stroke="#ffca70" stroke-width="2.5"/>
            <circle r="345" fill="none" stroke="#35142a" stroke-width="19"/>
            <circle r="345" fill="none" stroke="url(#brass)" stroke-width="13"/>
            <circle r="298" fill="url(#brass)" stroke="#361123" stroke-width="5"/>
            <circle r="290" fill="url(#felt)" stroke="#fdd679" stroke-width="2"/>
            <circle r="290" fill="url(#felt-weave)"/>
            <circle r="282" fill="none" stroke="#eeaa69" stroke-dasharray="6 6" stroke-linecap="round" stroke-width="2.5"/>
            ${repeat(6, i => rotate(60 * i, sector))}
            <circle r="85" fill="url(#brass)" stroke="#541427" stroke-width="4"/>
            <circle r="76" stroke="#f8db8c" stroke-width="2" fill="#6c2131"/>
        </g>`
}

// A cluster of twelve grapes for midnight.
function grapes() {
    const fruit = [[12, 118], [-8, 88], [31, 82], [56, 49], [-34, 49], [10, 52],
                   [-42, 13], [54, 6], [18, 8], [-12, 23], [36, 39], [13, 69]]
    return `<path d="M10 26Q-1 -24 42 -48" fill="none" stroke="#63401c" stroke-width="11" stroke-linecap="round"/>
        <path d="M11 8Q-15 -58 -86 -39L-74 -23L-98 -12Q-44 32 11 8" fill="#488352" stroke="#30583c" stroke-width="3"/>
        <path d="M5 6L-74 -26M-37 -11L-42 -34M-24 -6L-57 2" fill="none" stroke="#a9c369" stroke-width="3"/>
        ${fruit.map(([x, y]) => place(x, y, `<circle r="22.5" fill="url(#grape)" stroke="#6b6426" stroke-width="2"/>
            <ellipse cx="-7" cy="-10" rx="6" ry="3.5" fill="#fffad5" opacity=".9" transform="rotate(-20)"/>`)).join('')}`
}

function table() {
    const confetti = ['#fa8262', '#ffd459', '#9dceb6', '#ffd78c', '#f0a3ab']
    return `<defs>
        <radialGradient id="shadow" r=".68"><stop offset=".4" stop-color="#a7491c" stop-opacity=".08"/>
            <stop offset="1" stop-color="#4f1121" stop-opacity=".6"/></radialGradient>
        <radialGradient id="lamp"><stop stop-color="#fffdcb"/><stop offset=".28" stop-color="#ffcb44" stop-opacity=".6"/>
            <stop offset="1" stop-color="#ffaf32" stop-opacity="0"/></radialGradient>
        <radialGradient id="grape" cx=".33" cy=".22" r=".77"><stop stop-color="#eee67d"/>
            <stop offset=".74" stop-color="#c5c546"/><stop offset="1" stop-color="#849034"/></radialGradient>
        <pattern id="cloth" width="64" height="64" patternUnits="userSpaceOnUse">
            <rect width="64" height="64" fill="#8f2730"/>
            <path d="M0 14H64M14 0V64" stroke="#4b1629" stroke-width="21" opacity=".4"/>
            <path d="M0 38H64M38 0V64" stroke="#eb7a55" stroke-width="7" opacity=".45"/>
            <path d="M0 14H64M14 0V64M0 46H64M46 0V64" stroke="#ffcd69" stroke-width="1.5" opacity=".48"/>
        </pattern>
        </defs>
        <path fill="url(#shadow)" d="M0 0H1920V1080H0Z"/>
        <g transform="translate(-65 799) rotate(2)">
            <rect y="-5" width="2060" height="420" fill="#431427" opacity=".4"/>
            <rect width="2060" height="420" fill="url(#cloth)"/>
            <path d="M0 5H2060M0 17H2060" stroke="#f5ba66" stroke-width="3" stroke-dasharray="8 4"/>
        </g>
        ${repeat(130, i => place(17 + (i * 197 % 1900), 28 + (i * 281 % 766),
            i % 3 ? rotate(i * 73, `<rect x="-4" y="-10" width="8" height="20" rx="2" fill="${confetti[i % 5]}"/>`) :
            star(0, 0, i % 6 + 13, '#ffdc75', i)))}
        <path d="M-14 3Q121 104 280 -8M612 -12Q800 105 995 -11M1670 -13Q1842 107 1944 4" stroke="#57292a" fill="none" stroke-width="5"/>
        ${[[32,31],[100,50],[174,46],[236,21],[666,17],[731,41],[799,47],[865,39],[932,21],[1726,21],[1782,44],[1851,49],[1917,28]].map(([x,y]) =>
            place(x, y, `<circle r="47" fill="url(#lamp)"/><circle r="9" fill="#fff5ae" stroke="#f6b249" stroke-width="2"/>`)).join('')}
        ${place(53, 105, rotate(34, grapes()))}
        ${place(857, 98, rotate(-24, `<g transform="scale(.77)">${grapes()}</g>`))}
        ${place(1904, 707, rotate(-15, grapes()))}
    `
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
    const side = `${place(99, 138, firework(80, '#dc7641', '#fbaf27'))}
        ${place(222, 85, firework(42, '#a44250', '#e79537'))}
        ${star(71, 33, 22, '#f4ae29', 10)}${star(196, 184, 25, '#e74941', 8)}
        ${star(250, 149, 16, '#efac2e')}${star(165, 235, 13, '#f7a922')}
        <path d="M242 246Q261 236 248 219C233 205 218 227 241 229Q269 226 277 196" stroke="#f8a925" stroke-width="6" fill="none" stroke-linecap="round"/>`
    return side + `<g transform="translate(840 0) scale(-1 1)">${side}</g>`
}

function enamel() {
    return `<defs>
        <linearGradient id="shine" x2="0" y2="1">
            <stop stop-color="white" stop-opacity=".43"/><stop offset=".25" stop-color="white" stop-opacity="0"/>
            <stop offset=".72" stop-color="#690a24" stop-opacity="0"/><stop offset="1" stop-color="#690a24" stop-opacity=".4"/>
        </linearGradient></defs>
        <circle cx="64" cy="64" r="63" fill="url(#shine)"/>
        <path d="M22 30A54 54 0 0 1 77 12" fill="none" stroke="#fffae5" stroke-width="5" stroke-linecap="round" opacity=".8"/>`
}

function icon() {
    const corners = [[-104,-104],[104,-104],[-104,104],[104,104]]
    const pips = corners.map(([x,y])=>place(x, y, `<circle r="40" fill="#6a2436"/>
        <circle cy="-3" r="34" fill="#3c182d"/><path d="M-23 13 Q0 44 24 11" fill="#803f45"/>`)).join('')
    return `<defs>${brass}
        <radialGradient id="red" cx=".40" cy=".29" r=".72"><stop stop-color="#df5b39"/><stop offset="1" stop-color="#6b1b31"/></radialGradient>
        <linearGradient id="cream" x2="0" y2="1"><stop stop-color="#fffef0"/><stop offset="1" stop-color="#ffe2a8"/></linearGradient>
    </defs>
    <rect x="96" y="107" width="832" height="832" rx="191" fill="#451425"/>
    <rect x="96" y="89" width="832" height="832" rx="191" fill="url(#brass)"/>
    <rect x="115" y="108" width="794" height="794" rx="177" fill="url(#red)" stroke="#681b30" stroke-width="8"/>
    <rect x="137" y="130" width="750" height="750" rx="158" fill="none" stroke="#fdd773" stroke-width="6" stroke-dasharray="14 12"/>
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
    draw('wheel', 850, 850, wheel(), 1020)
    draw('party', 1920, 1080, table(), 1920)
    draw('card', 1024, 840, stationery(), 1024)
    draw('title', 900, 210, title(), 1350)
    draw('fireworks', 840, 270, celebration(), 840)
    draw('enamel', 128, 128, enamel(), 128)
    draw('icon', 1024, 1024, icon(), 1024)
}
