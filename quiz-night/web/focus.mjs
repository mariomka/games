// The same two changes as `focus.blood` makes to the Metal shader: a softer scene behind a card, and a
// card that slides in while its page stays cached.
const SAMPLE = "    var color = textureLoad(image, at, 0).rgb;\n    let soft =";
const OVERLAY = "    let text = textureSample(overlay, linear_filter, v.uv);\n";
const FILTER = `    var color = textureLoad(image, at, 0).rgb;
    if frame.curtain.x > 0.0 {
        let offset = vec2f(frame.curtain.x * 0.0040 * frame.viewport.y) / frame.viewport.xy;
        var blurred = color * 4.0;
        for (var n = 0; n < 4; n++) {
            blurred += textureSampleLevel(image, linear_filter, v.uv + corners[n] * offset, 0).rgb;
            let straight = select(vec2f(0.0, f32(n) * 2.0 - 5.0), vec2f(f32(n) * 2.0 - 1.0, 0.0), n < 2);
            blurred += textureSampleLevel(image, linear_filter, v.uv + straight * offset, 0).rgb * 2.0;
        }
        color = blurred * 0.0625;
    }
    let soft =`;
const SLIDE = `    var text = textureSample(overlay, linear_filter, v.uv);
    if frame.viewport.w != 0.0 {
        let unit = min(frame.viewport.x / 1920.0, frame.viewport.y / 1080.0);
        var point = (v.uv - 0.5) * frame.viewport.xy / unit;
        let ribbon = frame.viewport.w < 0.0;
        let shift = abs(frame.viewport.w);
        let stop = select(375.0, -264.0, ribbon);
        if point.y < stop {
            if ribbon { point.y += shift * 66.0; }
            else {
                point.y -= shift * 42.0;
                let pivot = vec2f(0.0, -83.0);
                point = pivot + (point - pivot) / (1.0 - 0.14 * shift);
            }
            let uv = 0.5 + point * unit / frame.viewport.xy;
            text = select(vec4f(0.0), textureSampleLevel(overlay, linear_filter, uv, 0) * (1.0 - shift * 0.76), point.y < stop);
        }
    }
`;

export function focus(code) {
    for (const [from, to] of [[SAMPLE, FILTER], [OVERLAY, SLIDE]]) {
        if (code.split(from).length !== 2) throw Error("The last pass has changed. Compare it with focus.blood");
        code = code.replace(from, () => to);
    }
    return code;
}
