// Screen-space contact shade, the six-level glow and the ink pass in engine/shader.blood.
@group(0) @binding(7) var linear_filter: sampler;
@group(0) @binding(8) var image: texture_2d<f32>;
@group(0) @binding(9) var shapes: texture_multisampled_2d<f32>;
@group(0) @binding(10) var overlay: texture_2d<f32>;
@group(0) @binding(11) var contact: texture_2d<f32>;
@group(0) @binding(12) var bloom: texture_2d<f32>;

fn normal_of(shape: vec4f) -> vec3f {
    let z = sqrt(max(1.0 - dot(shape.xy, shape.xy), 0.0));
    return vec3f(shape.xy, select(z, -z, shape.w < 0));
}

fn split_pixel(at: vec2i, first: vec4f) -> bool {
    if !MULTISAMPLED { return false; }
    let b = textureLoad(shapes, at, 1);
    let c = textureLoad(shapes, at, 2);
    let d = textureLoad(shapes, at, 3);
    return any((first != b) | (first != c) | (first != d));
}

// Green asks for four samples and blue for an ink search. On odd sizes do both.
fn ink_checks(at: vec2i) -> vec2f {
    let size = vec2i(textureDimensions(shapes));
    if ((size.x | size.y) & 1) != 0 { return vec2f(1); }
    let base = at * 2;
    let a = textureLoad(shapes, base, 0);
    let b = textureLoad(shapes, base + vec2i(1, 0), 0);
    let c = textureLoad(shapes, base + vec2i(0, 1), 0);
    let d = textureLoad(shapes, base + vec2i(1, 1), 0);
    if split_pixel(base, a) || split_pixel(base + vec2i(1, 0), b)
        || split_pixel(base + vec2i(0, 1), c) || split_pixel(base + vec2i(1, 1), d) {
        return vec2f(1);
    }
    let last = size - 1;
    let right = textureLoad(shapes, min(base + vec2i(2, 0), last), 0);
    let below = textureLoad(shapes, min(base + vec2i(0, 2), last), 0);
    let inside = max(abs(b - a), max(abs(c - a), abs(d - a)));
    let spread = max(inside, max(abs(right - a), abs(below - a)));
    let flat = all(spread <= vec4f(0.02, 0.02, 0.08, 0.0));
    return vec2f(0, select(1.0, 0.0, flat));
}

@fragment fn contact_fragment(v: Screen) -> @location(0) vec4f {
    let size = vec2f(textureDimensions(shapes));
    let here = textureLoad(shapes, vec2i(v.uv * size), 0);
    let checks = ink_checks(vec2i(v.clip.xy));
    if here.z >= FAR_AWAY * 0.5 || abs(here.w) < 1.5 { return vec4f(1.0, checks, 0.0); }
    let normal = normal_of(here);
    let place = ray_through(v.uv) * here.z;
    let reach = 0.75;
    let spread = reach / (here.z * length(frame.above.xyz));
    let turn = hash(v.clip.xy) * 6.283;
    var hidden = 0.0;
    const TAPS = 12;
    for (var i = 0; i < TAPS; i++) {
        let radius = sqrt((f32(i) + 0.5) / f32(TAPS));
        let angle = turn + f32(i) * 2.4;
        let uv = v.uv + vec2f(cos(angle) * size.y / size.x, sin(angle)) * radius * spread * 0.5;
        let there = textureLoad(shapes, vec2i(clamp(uv, vec2f(0), vec2f(0.9999)) * size), 0);
        let gap = ray_through(uv) * there.z - place;
        let distance = length(gap);
        let rise = dot(gap, normal) / max(distance, 0.001);
        hidden += smoothstep(0.12, 0.6, rise) * (1.0 - smoothstep(reach * 0.5, reach * 1.4, distance));
    }
    return vec4f(1.0 - hidden / f32(TAPS), checks, 0.0);
}

@fragment fn mip_fragment(v: Screen) -> @location(0) vec4f {
    return textureSampleLevel(image, linear_filter, v.uv, 0);
}

@fragment fn bright_fragment(v: Screen) -> @location(0) vec4f {
    let color = textureSample(image, linear_filter, v.uv).rgb;
    let top = max(color.r, max(color.g, color.b));
    return vec4f(min(color * smoothstep(frame.finish.x, frame.finish.x + 0.45, top), vec3f(4)), 1.0);
}

const corners = array(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1));

@fragment fn shrink_fragment(v: Screen) -> @location(0) vec4f {
    let pixel = 1.0 / vec2f(textureDimensions(image));
    var sum = textureSample(image, linear_filter, v.uv).rgb * 4.0;
    for (var n = 0; n < 4; n++) {
        sum += textureSample(image, linear_filter, v.uv + corners[n] * pixel).rgb;
    }
    return vec4f(sum / 8.0, 1.0);
}

@fragment fn grow_fragment(v: Screen) -> @location(0) vec4f {
    let pixel = 1.0 / vec2f(textureDimensions(image));
    var sum = vec3f(0);
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let at = v.uv + vec2f(f32(x), f32(y)) * pixel;
            sum += textureSample(image, linear_filter, at).rgb * f32((2 - abs(x)) * (2 - abs(y)));
        }
    }
    return vec4f(sum / 16.0 * 0.85, 1.0);
}

fn parted(here: vec4f, there: vec4f) -> f32 {
    let a = abs(here.w);
    let b = abs(there.w);
    if select(b, a, here.z < there.z) < 1.5 { return 0.0; }
    // Nor does the ground where they stand in it.
    let is_rooted = min(a, b) > 0.5 && min(a, b) < 1.5 && abs(here.z - there.z) < 0.15;
    if is_rooted { return 0.0; }
    let nearest = min(here.z, there.z);
    if a != b { return 1.0; }
    if abs(here.z - there.z) > 0.35 + nearest * 0.02 { return 0.9; }
    let bend = dot(normal_of(here), normal_of(there));
    return 0.55 * (1.0 - smoothstep(0.55, 0.75, bend));
}

const around = array(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));

@fragment fn finish_fragment(v: Screen) -> @location(0) vec4f {
    let at = vec2i(v.clip.xy);
    let last = vec2i(textureDimensions(shapes)) - 1;
    var color = textureLoad(image, at, 0).rgb;
    let soft = 1.0 / vec2f(textureDimensions(contact));
    var light = vec3f(0);
    for (var n = 0; n < 4; n++) {
        light += textureSample(contact, linear_filter, v.uv + corners[n] * soft).rgb;
    }
    let covered = smoothstep(0.08, 0.75, 1.0 - light.r * 0.25) * frame.finish.z;
    color *= mix(vec3f(1), frame.shade.rgb * 0.75, covered);

    // Check a smooth neighbourhood once. At silhouettes keep all four samples distinct.
    let samples = select(4, 1, !MULTISAMPLED || light.g == 0.0);
    var line = 0.0;
    var closest = FAR_AWAY;
    var source = at;
    let max_width = 1.35;
    let reach = max_width * frame.viewport.y / 1080.0;
    for (var s = 0; s < samples; s++) {
        let here = textureLoad(shapes, at, s);
        closest = min(here.z, closest);
        if light.b == 0.0 { break; }
        var strongest = 0.0;
        for (var ring = 1; ring <= 3; ring++) {
            let within = reach >= f32(ring - 1);
            for (var n = 0; n < 4; n++) {
                let place = clamp(at + around[n] * ring, vec2i(0), last);
                let there = textureLoad(shapes, place, s);
                let apart = parted(here, there);
                if apart <= 0.0 { continue; }
                if there.z < closest - 0.05 { closest = there.z; source = place; }
                if !within { continue; }
                let depth = min(here.z, there.z);
                let wide = clamp(frame.viewport.z * 26.0 / depth, 0.55, max_width)
                         * frame.viewport.y / 1080.0 * select(1.0, 0.7, apart < 0.6);
                strongest = max(strongest, apart * saturate(wide - f32(ring) + 1.0));
            }
        }
        line += strongest;
    }
    if samples == 1 { line = (line + line + line) + line; }
    line *= 0.25;
    let far = 1.0 - exp(-max(closest - frame.fog.x, 0.0) * frame.fog.y * 1.6);
    let body = textureLoad(image, source, 0).rgb;
    let ink = body * body * 0.30 * frame.ink.rgb + frame.ink.rgb * 0.045;
    color = mix(color, ink, line * frame.ink.w * (1.0 - 0.85 * saturate(far)));

    // Shafts of light slant down behind the carriers, broader and softer far away.
    let shaft_at = vec2f(v.uv.x * frame.viewport.x / frame.viewport.y, v.uv.y);
    let slant = normalize(vec2f(-frame.light.x, frame.light.y));
    let across = dot(shaft_at, vec2f(slant.y, -slant.x)) + frame.eye.x * 0.012;
    let beam = noise(vec2f(across * 5.0, frame.eye.w * 0.05)) * 0.6 + noise(vec2f(across * 13.0, frame.eye.w * 0.09 + 5.0)) * 0.4;
    let room = smoothstep(16.0, 42.0, closest) * (1.0 - smoothstep(0.1, 1.0, v.uv.y));
    color += frame.sky_glow.rgb * smoothstep(0.48, 0.82, beam) * room * (0.05 + 0.18 * frame.sky_glow.w) * (1.0 + 1.6 * frame.light.w);

    color += textureSample(bloom, linear_filter, v.uv).rgb * frame.finish.y;

    // Grade: roll off the brightest light, tint the darks and lights, then the corners.
    color = color * (1.0 + color * 0.10) / (1.0 + color * 0.16);
    let bright = dot(color, vec3f(0.3, 0.59, 0.11));
    color = mix(vec3f(bright), color, frame.grade_light.w);
    color *= mix(frame.grade_dark.rgb, frame.grade_light.rgb, smoothstep(0.0, 0.8, bright));
    color = saturate((color - 0.5) * frame.grade_dark.w + 0.5);
    let corner = (v.uv - 0.5) * vec2f(1.0, 0.85);
    color *= 1.0 - frame.finish.w * smoothstep(0.25, 0.95, dot(corner, corner) * 2.2);
    color += (hash(v.clip.xy) - 0.5) / 255.0;

    let text = textureSample(overlay, linear_filter, v.uv);
    color = mix(color, color * 0.2, frame.curtain.x);
    color = color * (1.0 - text.a * frame.curtain.y) + text.rgb * frame.curtain.y;
    color = mix(color, frame.curtain_color.rgb, frame.curtain.z);

    // The frame counter: letters of 3 by 5 dots in cells of 4, on a dark panel.
    if frame.meter_place.w > 0.0 {
        let dots = floor((v.clip.xy - frame.meter_place.xy) / frame.meter_place.z);
        if dots.x >= 0.0 && dots.y >= 0.0 && dots.x < 65.0 && dots.y < 9.0 {
            let tile = vec2i(dots) - 2;
            let is_letter = tile.x >= 0 && tile.y >= 0 && tile.y < 5 && tile.x < 64 && tile.x % 4 < 3;
            var is_lit = false;
            if is_letter {
                let cell = tile.x / 4;
                let picture = u32(frame.meter[cell / 4][cell % 4]);
                is_lit = ((picture >> u32(14 - tile.y * 3 - tile.x % 4)) & 1u) == 1u;
            }
            color = select(mix(color, vec3f(0.10, 0.08, 0.18), 0.72), vec3f(1.0, 0.97, 0.88), is_lit);
        }
    }
    return vec4f(color, 1.0);
}
