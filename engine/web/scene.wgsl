// engine/shader.blood 2395db8f099d017ed3c9e43b63ed6237ce1f622ad6eed9d254fb851745af7cb2
// The build supplies Frame, material IDs and the shared Metal math.
// CLAY is true in a game made of VINYL, STAR and CRAYON, and false in one without them. Each gets a shader without
// the materials of the other. MIXED keeps both, for a game that also has painted cards.
// All sample and derivative branches depend on flat, per-primitive material data.
const FAR_AWAY = 5000.0;
@group(0) @binding(1) var large: texture_2d_array<f32>;
@group(0) @binding(2) var small: texture_2d_array<f32>;
@group(0) @binding(3) var edge_filter: sampler;
@group(0) @binding(4) var repeating: sampler;
@group(0) @binding(5) var shade_map: texture_depth_2d;
@group(0) @binding(6) var shadow_filter: sampler_comparison;
@group(0) @binding(13) var panorama: texture_2d<f32>;

struct Mesh {
    @location(0) position: vec4f,
    @location(1) normal: vec4f,
    @location(2) placement: vec4f,
    @location(3) scale: vec4f,
    @location(4) rotation: vec4f,
    @location(5) color: vec4f,
    @location(6) extra: vec4f,
}

struct Varying {
    @builtin(position) clip: vec4f,
    @location(0) world: vec3f,
    @location(1) normal: vec3f,
    @location(2) color: vec3f,
    @location(3) local: vec3f,
    @location(4) @interpolate(flat) phase: f32,
    @location(5) @interpolate(flat) glow: f32,
    @location(6) @interpolate(flat) span: f32,
    @location(7) @interpolate(flat) fade: f32,
    @location(8) @interpolate(flat) surface: u32,
    @location(9) @interpolate(flat) paint: u32,
    @location(10) @interpolate(flat) material: u32,
}

struct Solid {
    @location(0) color: vec4f,
    @location(1) shape: vec4f,
}

struct Painted {
    @location(0) color: vec4f,
    @location(1) shape: vec4f,
    @builtin(sample_mask) kept: u32,
}

fn through(columns: array<vec4f, 4>, p: vec3f) -> vec4f {
    return columns[0] * p.x + columns[1] * p.y + columns[2] * p.z + columns[3];
}

fn turned(v: vec3f, q: vec4f) -> vec3f {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

fn tint_of(w: f32) -> vec3f {
    if w < 1.5 { return vec3f(1); }
    let bits = u32(w) - 2u;
    return vec3f(f32((bits >> 15u) & 255u), f32((bits >> 7u) & 255u), f32(bits & 127u) * 2.00787) / 255.0;
}

fn standing(v: Mesh) -> vec3f {
    let local = v.position.xyz * v.scale.xyz;
    var world = turned(local, v.rotation) + v.placement.xyz;
    let material = u32(v.extra.x);
    let time = frame.eye.w;
    let way = frame.wind.xy;
    if material == GRASS || material == BLADES {
        let height = max(local.y, 0.0);
        let gust = sin(dot(world.xz, way) * 0.42 - time * 2.1) * 0.5 + 0.5;
        let flutter = sin(world.x * 2.3 + world.z * 1.7 + time * 4.0 + v.extra.w) * 0.18;
        let lean = 1.15 * tanh((0.25 + gust * 0.8 + flutter) * frame.wind.z * v.extra.y / 1.15);
        let upright = 1.0 / sqrt(1.0 + lean * lean);
        let shift = way * lean * upright * height;
        world += vec3f(shift.x, -(1.0 - upright) * height, shift.y);
        for (var p = 0; p < 2; p++) {
            let off = v.placement.xz - frame.players[p].xz;
            var near = 1.0 - smoothstep(0.25, 0.95, length(off));
            near *= 1.0 - smoothstep(0.2, 0.9, abs(v.placement.y - frame.players[p].y));
            let bent = normalize(off + 0.0001) * near * height * 0.9;
            world += vec3f(bent.x, -near * height * 0.6, bent.y);
        }
    } else if material == FOLIAGE || material == CARD {
        let reach = max(local.y, 0.0) * v.extra.y;
        let swing = sin(time * 1.25 + v.extra.w + world.x * 0.3) * 0.6 + sin(time * 2.7 + v.extra.w * 2.0) * 0.25 + 0.4;
        let shift = way * swing * reach * frame.wind.z;
        world += vec3f(shift.x, 0, shift.y);
        world.y += sin(time * 3.1 + dot(world, vec3f(1.7, 2.3, 1.1))) * 0.02 * min(v.extra.y * 10.0, 1.0);
    } else if material == CLOUD || material == PUFF {
        world.x += sin(time * 0.07 + v.extra.w) * v.scale.x * 0.16;
        world.y += sin(time * 0.23 + v.extra.w) * v.scale.y * 0.03;
    }
    return world;
}

fn varied(v: Mesh) -> Varying {
    var o: Varying;
    o.world = standing(v);
    o.clip = through(frame.view_projection, o.world);
    o.normal = turned(v.normal.xyz / max(v.scale.xyz, vec3f(0.0001)), v.rotation);
    let tint = tint_of(v.position.w);
    o.material = u32(v.extra.x);
    let card = o.material == CARD || o.material == BLADES || o.material == PUFF;
    o.color = v.color.rgb * select(tint, pow(vec3f(tint.z), vec3f(1.35, 0.85, 0.80)), card);
    o.local = select(v.position.xyz, tint, card);
    o.paint = u32(v.color.w);
    o.glow = v.extra.z;
    o.phase = v.extra.w;
    o.span = v.extra.y;
    o.fade = v.scale.w;
    let group = u32(v.placement.w);
    let part = select(u32(v.normal.w), 0u, o.material == ROPE);
    o.surface = select(2u + (group * 8u + part) % 1000u, group, group < 2u);
    return o;
}

@vertex fn scene_vertex(v: Mesh) -> Varying { return varied(v); }

@vertex fn ghost_vertex(v: Mesh) -> Varying {
    var o = varied(v);
    let nearer = through(frame.view_projection, o.world + normalize(frame.eye.xyz - o.world) * 0.32);
    o.clip.z = nearer.z / nearer.w * o.clip.w;
    return o;
}

@fragment fn ghost_fragment(v: Varying) -> @location(0) vec4f {
    let stripe = fract((v.clip.x + v.clip.y) / (frame.viewport.y * 0.011));
    if stripe > 0.76 { discard; }
    return vec4f(v.color * 0.95 + frame.rim.rgb * 0.22 + 0.10, 1.0);
}

// A page or an unknown id samples transparent layer zero. Cards have normalised UVs.
fn card_paint(id: u32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
    if id == PANORAMA { return textureSampleGrad(panorama, edge_filter, uv, dx, dy); }
    let boundary = textureNumLayers(large);
    if id < boundary { return textureSampleGrad(large, edge_filter, uv, id, dx, dy); }
    let layer = id - boundary + 1u;
    return textureSampleGrad(small, edge_filter, uv, select(0u, layer, layer < textureNumLayers(small)), dx, dy);
}

struct Shade {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
    @location(1) @interpolate(flat) paint: u32,
}

fn sun_position(v: Mesh) -> vec4f {
    let p = through(frame.sun_projection, standing(v));
    return vec4f(p.xy, clamp(p.z, 0.0, p.w), p.w);
}

@vertex fn shade_vertex(v: Mesh) -> @builtin(position) vec4f { return sun_position(v); }

@vertex fn shade_cut_vertex(v: Mesh) -> Shade {
    return Shade(sun_position(v), tint_of(v.position.w).xy, u32(v.color.w));
}

@fragment fn shade_cut_fragment(v: Shade) {
    if card_paint(v.paint, v.uv, dpdx(v.uv), dpdy(v.uv)).a < 0.5 { discard; }
}

fn sky(ray: vec3f) -> vec3f {
    let rise = ray.y + frame.sky_top.w;
    var color = mix(frame.sky_horizon.rgb, frame.sky_top.rgb, smoothstep(0.0, 0.21, rise));
    color = mix(color, frame.sky_low.rgb, 1.0 - smoothstep(-0.30, 0.0, rise));
    let lifted = normalize(vec3f(ray.x, rise, ray.z));
    let toward = max(dot(lifted, frame.sun_seen.xyz), 0.0);
    color += frame.sky_glow.rgb * (pow(toward, 6.0) * 0.35 + pow(toward, 40.0) * 0.5) * frame.sky_glow.w;
    return color;
}

fn sunlit(world: vec3f, normal: vec3f) -> f32 {
    let at = through(frame.sun_projection, world + normal * 0.07);
    let uv = at.xy * vec2f(0.5, -0.5) + 0.5;
    let border = abs(at.xy);
    if max(border.x, border.y) > 0.98 || at.z > 1.0 { return 1.0; }
    let texel = 1.0 / f32(textureDimensions(shade_map).x);
    var sum = 0.0;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let offset = vec2f(f32(x), f32(y)) * texel * 1.1;
            sum += textureSampleCompareLevel(shade_map, shadow_filter, uv + offset, at.z - 0.0006);
        }
    }
    return smoothstep(0.25, 0.75, sum / 9.0);
}

// The same with a wide soft edge, for smooth toys in a room. Neighbouring pixels look at other places, which
// the eye blends into one. The edge is as wide on the smaller map of a phone.
fn softly_lit(world: vec3f, normal: vec3f, pixel: vec2f) -> f32 {
    let at = through(frame.sun_projection, world + normal * 0.10);
    let uv = at.xy * vec2f(0.5, -0.5) + 0.5;
    if max(abs(at.x), abs(at.y)) > 0.98 || at.z > 1.0 { return 1.0; }
    let turn = 6.2832 * fract(52.9829189 * fract(dot(floor(pixel), vec2f(0.06711056, 0.00583715))));
    var sum = 0.0;
    const TAPS = 16;
    for (var n = 0; n < TAPS; n++) {
        let angle = turn + f32(n) * 2.39996;
        let off = vec2f(cos(angle), sin(angle)) * sqrt((f32(n) + 0.5) / f32(TAPS)) * 15.0 / 4096.0;
        sum += textureSampleCompareLevel(shade_map, shadow_filter, uv + off, at.z - 0.0016);
    }
    return sum / f32(TAPS);
}

fn overcast(world: vec3f) -> f32 {
    let at = (world.xz + frame.light.xz * world.y) * 0.085 - frame.wind.xy * frame.eye.w * 0.028;
    let cover = noise(at) * 0.65 + noise(at * 2.3 + 7.0) * 0.35;
    return max(1.0 - smoothstep(0.60, 0.68, cover), frame.wind.w);
}

fn built_of(color: vec3f) -> u32 {
    let most = max(color.r, max(color.g, color.b));
    let green = color.g / most;
    let blue = color.b / most;
    if color.r == most && green < 0.58 && most > 0.70 { return 3u; }
    if green < 0.80 || most < 0.55 { return 0u; }
    return select(1u, 2u, most > 0.92 && blue < 0.92);
}

// Every surface that tiles belongs to the large array.
fn grain(p: vec3f, normal: vec3f, id: u32, worn: bool) -> vec3f {
    let weight = pow(abs(normal), vec3f(6));
    let top = select(p.xz / 5.0, p.zx / 3.6, worn);
    let side = select(vec2f(p.x, -p.y) / 5.0, p.xy / 3.6, worn);
    let end = select(vec2f(p.z, -p.y) / 5.0, p.zy / 3.6, worn);
    let seen = textureSample(large, repeating, top, id).rgb * weight.y
             + textureSample(large, repeating, side, id).rgb * weight.z
             + textureSample(large, repeating, end, id).rgb * weight.x;
    let sum = seen / (weight.x + weight.y + weight.z);
    if !worn { return sum; }
    let usual = textureSampleLevel(large, repeating, vec2f(0.5), id, 12.0).rgb;
    return mix(vec3f(1.0), sum / max(usual, vec3f(0.05)), 0.85);
}

struct Water {
    color: vec3f,
    foamy: vec2f,
    solid: f32,
}

fn falls(local: vec3f, phase: f32, time: f32, base: vec3f) -> Water {
    var color = base;
    let down = -local.y;
    let run = local.z * 0.8 + down * 16.0;
    let u = local.x + sin(run * 0.35 + phase) * 0.02;
    // It gathers speed, so the pattern stretches on the way down.
    let moved = pow(max(run + 2.0, 0.0), 0.8) * 1.7 - time * 3.4;
    // Folds of deeper and lighter water.
    let fold = noise(vec2f(u * 11.0 + phase + noise(vec2f(u * 3.0, moved * 0.3)) * 1.2, moved * 0.09));
    color *= vec3f(1.10, 1.28, 1.30);
    color = mix(color * vec3f(0.60, 0.80, 0.93), color, smoothstep(0.34, 0.40, fold));
    color = mix(color, color * vec3f(1.55, 1.20, 1.08), smoothstep(0.60, 0.66, fold));
    // Torn clumps of foam ride down with it, trail threads and break up.
    let slant = moved * 0.36 - u * 0.5 - noise(vec2f(u * 7.0 + phase, moved * 0.10)) * 1.7;
    let across = fract(slant * 0.5);
    let thread_length = 0.04 + 0.30 * noise(vec2f(u * 26.0 + phase, floor(slant * 0.5) * 3.7 + moved * 0.08));
    let broken = noise(vec2f(u * 6.0 - phase, moved * 0.35)) * 0.6 + noise(vec2f(u * 15.0, moved * 0.5)) * 0.4;
    var foam = smoothstep(0.0, 0.03, across - (1.0 - thread_length)) * smoothstep(0.47, 0.53, broken);
    // Fine bright threads between them.
    foam = max(foam, 0.8 * smoothstep(0.70, 0.74, noise(vec2f(u * 30.0 + phase, moved * 0.07)) * 0.82 + broken * 0.22));
    // Foam where it bends over the lip, dripping into the fall.
    let drip = noise(vec2f(u * 13.0 + phase, time * 0.9)) * 1.5 + noise(vec2f(u * 31.0, time * 1.6)) * 0.6;
    foam = max(foam, smoothstep(-0.05, 0.08, run - 0.12) * (1.0 - smoothstep(-0.05, 0.05, run - 0.35 - drip)));
    // And at the sides, wider further down.
    let torn = noise(vec2f(moved * 0.9, phase + sign(u) * 7.0)) * 0.6 + noise(vec2f(moved * 2.6, phase - sign(u) * 3.0)) * 0.4;
    let side = 0.5 - abs(u);
    foam = max(foam, 1.0 - smoothstep(0.0, 0.015, side - 0.02 - torn * (0.03 + down * 0.06)));
    // It breaks into spray before the clouds.
    let ragged = noise(vec2f(u * 8.0, moved * 0.8)) * 0.6 + noise(vec2f(u * 19.0, moved * 1.6)) * 0.4;
    foam = max(foam, smoothstep(0.0, 0.05, down - 0.72 + ragged * 0.45));
    let foamy = vec2f(foam, 0.80 + 0.20 * smoothstep(0.35, 0.45, broken));
    let veil = step(0.015 + torn * 0.045, side) * 0.5 + step(0.035 + torn * 0.085, side) * 0.5;
    let end = 1.0 - smoothstep(0.62, 1.0, down + (ragged - 0.5) * 0.35);
    return Water(color, foamy, veil * end);
}

fn spray(local: vec2f, phase: f32, time: f32, color: vec3f) -> Water {
    let age = fract(time * 0.28 + phase);
    let turn = floor(time * 0.28 + phase);
    let at = local - vec2f((hash(vec2f(turn, phase * 9.0)) - 0.5) * 0.35, -0.22 + age * 0.34);
    let angle = atan2(at.y, at.x);
    let size = 0.10 + 0.20 * sqrt(age);
    let lumps = abs(sin(angle * 2.5 + turn * 1.7 + phase * 5.0)) * 0.05 + abs(sin(angle * 4.0 - phase * 3.0)) * 0.02;
    let off = length(at) - size - lumps * (0.5 + age);
    let foamy = vec2f(1.0, 0.45 + 0.55 * smoothstep(-0.12, 0.04, at.y + at.x * 0.3));
    let solid = (1.0 - smoothstep(-0.008, 0.008, off)) * (1.0 - smoothstep(0.35, 0.95, age)) * smoothstep(0.0, 0.08, age);
    return Water(color, foamy, solid);
}

// Thin an obstacle across both carriers, keeping their silhouettes readable.
fn cutaway(world: vec3f, view: vec3f, half_height: f32) -> f32 {
    var share = 1.0;
    for (var p = 0; p < 2; p++) {
        let radius = frame.players[p].w;
        let delta = frame.players[p].xyz + vec3f(0, half_height, 0) - world;
        let behind = -dot(delta, view);
        if behind <= 0.0 { continue; }
        var across = delta + view * behind;
        across.y = max(0.0, abs(across.y) - (half_height - radius));
        let rim = smoothstep(1.25 * radius, 2.5 * radius, length(across));
        share = min(share, mix(0.25, 1.0, rim));
    }
    return share;
}

fn shade(v: Varying, holes: bool) -> Painted {
    let normal = normalize(v.normal);
    let to_eye = frame.eye.xyz - v.world;
    let away = length(to_eye);
    let view = to_eye / away;
    let sun = frame.light.xyz;
    let time = frame.eye.w;
    var albedo = v.color;
    var kept = 15u;
    let is_clay = CLAY && (!MIXED || v.material == VINYL || v.material == STAR || v.material == CRAYON);
    let is_water = !is_clay && holes && v.material == WATER;
    let is_card = !is_clay && holes && (v.material == CARD || v.material == BLADES || v.material == PUFF);
    var foamy = vec2f(0);
    let is_woven = !is_clay && holes && v.material == WOVEN;
    if is_clay {
        if holes && v.material == CRAYON {
            // The edge of a dab is ragged. Its offset says how fresh it is, from 0 to 1.
            let ragged = length(v.local.xz) + (noise(v.world.xz * 5.0) - 0.5) * 0.30;
            let wax = waxy(v.world.xz, 0.0, albedo);
            albedo = wax.rgb;
            let solid = max(wax.a, v.phase) * (1.0 - smoothstep(0.86, 1.0, ragged));
            kept = (1u << u32(saturate(solid) * 4.0 + scattered(v.clip.xy))) - 1u;
            if kept == 0u { discard; }
        }
    } else if is_woven || (holes && v.material == BARE) {
        var surface: vec4f;
        if is_woven { surface = woven(v.local, v.world, v.span, v.phase, time, albedo); }
        else { surface = barren(v.local.xz, v.world.xz, albedo); }
        albedo = surface.rgb;
        kept = (1u << u32(saturate(surface.a) * 4.0 + scattered(v.clip.xy))) - 1u;
        if kept == 0u { discard; }
    } else if is_water {
        var water: Water;
        if v.glow > 0.0 { water = spray(v.local.xy, v.phase, time, albedo); }
        else { water = falls(v.local, v.phase, time, albedo); }
        foamy = water.foamy;
        albedo = water.color;
        kept = (1u << u32(saturate(water.solid) * 4.0 + 0.5)) - 1u;
        if kept == 0u { discard; }
    } else if is_card {
        let seen = card_paint(v.paint, v.local.xy, dpdx(v.local.xy), dpdy(v.local.xy));
        var solid = saturate((seen.a - 0.5) / max(fwidth(seen.a), 0.02) + 0.5);
        // A cloud seen from its side would be a spike, so it thins out as we turn past it.
        if v.material == PUFF { solid *= smoothstep(0.22, 0.50, abs(dot(normalize(cross(dpdx(v.world), dpdy(v.world))), view))); }
        kept = (1u << u32(solid * 4.0 + 0.5)) - 1u;
        if kept == 0 { discard; }
        albedo *= seen.rgb / max(seen.a, 0.01);
        // Little light reaches the foot of the grass, and the tips catch most of it.
        if v.material == BLADES { albedo *= mix(1.12, 0.74, smoothstep(0.35, 1.0, v.local.y)); }
    } else if v.material == TURF {
        albedo *= grain(v.world, normal, v.paint, false);
        // A trodden way wanders along the middle. `sky_post.terrain.way` is the same curve.
        let middle = sin(v.world.x * 0.31) * 0.75 + sin(v.world.x * 0.83 + 1.7) * 0.3;
        let ragged = (layered(v.world.xz * 1.6) - 0.47) * 1.5 + (noise(v.world.xz * 7.0) - 0.5) * 0.25;
        let off = abs(v.world.z - middle) + ragged;
        // Worn away in patches, with crumbs of earth in the grass and tufts in the earth.
        let crumbs = (noise(v.world.xz * 19.0) - 0.5) * 0.34;
        let trodden = (1.0 - smoothstep(0.90, 1.16, off + crumbs)) * step(0.9, normal.y) * v.span;
        var dirt = grain(v.world, normal, v.paint + 1u, false) * vec3f(1.0, 1.07, 1.45);
        dirt *= 0.90 + 0.14 * (1.0 - smoothstep(0.2, 0.9, off));
        albedo = mix(albedo * (1.0 - 0.13 * (1.0 - smoothstep(1.05, 1.55, off)) * v.span), dirt, trodden);
    } else if v.material == WORN {
        albedo *= grain(v.local, normal, v.paint, true);
    } else if v.material == BUILT {
        albedo *= grain(v.world, normal, v.paint + built_of(albedo), true);
    } else if v.material == SNOW {
        albedo = snowy(mix(v.world, v.local, v.span), normal, albedo);
    } else if v.material == ICE {
        albedo = icy(v.world, normal, albedo, v.phase);
    } else if v.paint > 0u {
        albedo *= grain(v.world, normal, v.paint, false);
    }

    if !is_clay && v.material == ROPE {
        let around = atan2(v.local.x, v.local.z) / 6.2832;
        let along = (v.phase + (v.local.y + 0.5) * v.span) * 9.5;
        // Three strands laid together. Each is round, so the light rolls over it.
        let strand = fract(along + around * 3.0);
        let groove = smoothstep(0.0, 0.16, strand) * (1.0 - smoothstep(0.84, 1.0, strand));
        albedo *= mix(0.50, 1.02, groove) * mix(1.0, 0.86, smoothstep(0.50, 0.58, strand));
    }

    let facing = dot(normal, sun);
    var lit: f32;
    var tone: f32;
    var shadow = 1.0;
    if is_clay {
        shadow = softly_lit(v.world, normal, v.clip.xy);
    } else if v.material != CLOUD && v.material != PUFF && v.material != FAR {
        shadow = sunlit(v.world, normal);
    }
    if is_clay {
        // Light wraps round a soft thing without any edge.
        lit = smoothstep(-0.35, 0.90, facing) * shadow;
        tone = 1.0;
    } else if v.material == GRASS {
        lit = shadow;
        let drift = noise(v.world.xz * 0.35 + time * 0.12 * frame.wind.xy);
        tone = 0.78 + 0.22 * smoothstep(0.35, 0.65, drift);
    } else if is_card {
        lit = shadow * smoothstep(-0.25, 0.15, facing);
        tone = 0.88 + 0.12 * smoothstep(0.35, 0.65, noise(v.world.xz * 0.35 + time * 0.12 * frame.wind.xy));
    } else if v.material == CLOUD {
        lit = smoothstep(-0.55, 0.45, facing + (noise(v.world.xy * 0.4) - 0.5) * 0.2);
        tone = 1.0;
    } else if v.material == FOLIAGE {
        lit = min(smoothstep(-0.12, 0.10, facing), shadow);
        tone = 0.80 + 0.20 * smoothstep(0.42, 0.56, facing);
    } else {
        lit = min(smoothstep(0.0, 0.07, facing), shadow);
        tone = 0.86 + 0.14 * smoothstep(0.50, 0.60, facing);
    }

    // Cloud shadows drift over everything that stands on the ground.
    let is_airborne = is_clay || v.material == PUFF || v.material == CLOUD || v.material == GLOW || v.material == ROPE || is_water || is_woven;
    var open_sky = 1.0;
    if !is_airborne { open_sky = overcast(v.world); }
    lit *= mix(select(0.40, 0.75, v.material == CAST), 1.0, open_sky);

    // The rope is what matters most, so it stays light in the shade.
    if !is_clay && v.material == ROPE { lit = max(lit, 0.6); }
    if is_water { lit = max(lit, 0.8); }

    // Shade is cooler and a little richer than light, never just darker.
    let up = normal.y * 0.5 + 0.5;
    var ambient = mix(frame.bounce.rgb, frame.shade.rgb, up);
    // The bright clouds below light the cliffs.
    let is_cliff = !is_clay && v.paint > 0 && v.material == 0;
    if is_cliff { ambient *= mix(1.78, 1.42, up) * vec3f(1.00, 1.00, 0.90); }
    if is_cliff {
        // Moss creeps over the ledges, and sun has bleached the corners that stick out.
        let moss = smoothstep(0.58, 0.90, normal.y + (noise(v.world.xz * 2.3 + v.world.y) - 0.5) * 0.9);
        albedo = mix(albedo, vec3f(0.55, 0.62, 0.30), moss * 0.75);
        let dust = smoothstep(0.55, 0.75, layered(v.world.xy * 0.5 + v.world.z * 0.4));
        albedo = mix(albedo, albedo * vec3f(1.12, 1.06, 0.98), dust);
    }
    let grey = dot(albedo, vec3f(0.3, 0.59, 0.11));
    var deep = max(mix(vec3f(grey), albedo, select(1.18, 0.78, is_cliff)), vec3f(0)) * ambient;
    // The carriers never sink into the dark.
    let is_star = is_clay && v.material == STAR;
    if v.material == CAST || is_star { deep *= max(1.16, 0.72 / dot(ambient, vec3f(0.3, 0.59, 0.11))); }
    // Pale walls and coats keep their colour better than leaves do under a yellow sun.
    var sunlight = frame.sun_color.rgb;
    let is_green = is_card || v.material == GRASS || v.material == FOLIAGE || v.material == TURF;
    if !is_green { sunlight = mix(vec3f(dot(sunlight, vec3f(0.33))), sunlight, 0.68); }
    if v.material == CAST || is_star { sunlight *= max(1.0, 0.95 / dot(sunlight, vec3f(0.3, 0.59, 0.11))); }
    if is_star {
        // Whoever plays keeps their own colours in a blue night, and does not outshine it.
        sunlight = mix(sunlight, vec3f(dot(sunlight, vec3f(0.3, 0.59, 0.11))), 0.75) * 0.88;
        let dim = dot(ambient, vec3f(0.3, 0.59, 0.11));
        deep = mix(deep, albedo * dim * max(1.16, 0.60 / dim), 0.75);
    }
    let bright = albedo * sunlight * tone;
    var color = mix(deep, bright, lit);
    // Light that has gone through the clay warms its dark side, so that yellow never turns to mud.
    let has_polish = is_clay && v.material != CRAYON;
    if has_polish { color += albedo * albedo * vec3f(0.20, 0.16, 0.11) * (1.0 - lit); }

    // The picture has the light and shade of a cloud. The sky decides their colours.
    if v.material == PUFF { color = mix(frame.cloud_shade.rgb, frame.cloud.rgb, smoothstep(0.62, 0.97, grey)) * v.glow; }

    // Foam and spray are the same stuff as clouds.
    if is_water { color = mix(color, mix(frame.cloud_shade.rgb, frame.cloud.rgb, foamy.y), foamy.x); }

    let edge = 1.0 - max(dot(normal, view), 0.0);
    let has_rim = !is_clay && (v.paint == 0 || v.material == WORN || v.material == BUILT) && !is_water && !is_woven && v.material != GRASS && v.material != FAR && normal.y < 0.8;
    if has_rim {
        let rim = smoothstep(0.62, 0.74, edge) * smoothstep(-0.35, 0.35, dot(normal, normalize(sun + vec3f(0, 0.4, -0.7))));
        color += frame.rim.rgb * rim * (0.35 + 0.65 * lit) * select(0.35, 0.8, v.material == CAST) * (0.25 + albedo);
    }
    if has_polish {
        // A broad gleam, a small bright one in it, and a pale edge that parts it from what is behind.
        let polish = 1.0 - saturate(v.span);
        let gleam = max(dot(normal, normalize(sun + view)), 0.0);
        color += frame.sun_color.rgb * (pow(gleam, 14.0) * 0.10 + pow(gleam, 70.0) * 0.26) * polish * (0.25 + 0.75 * shadow);
        color += (albedo * 0.7 + 0.3) * frame.rim.rgb * pow(edge, 3.0) * select(0.34, 0.60, is_star) * polish * saturate(1.35 - normal.y);
    }
    let is_polished = !is_clay && (v.material == GLOSS || v.material == ICE);
    if is_polished {
        let shine = pow(max(dot(normal, normalize(sun + view)), 0.0), 60.0);
        color += frame.sun_color.rgb * smoothstep(0.30, 0.42, shine) * 0.65 * shadow;
    }
    // Sun glints on falling water and on polished things wink on and off.
    let can_glint = is_water || is_polished;
    if can_glint {
        let cell = select((v.world.xy + v.world.z) * 9.0,
                          v.local.xz * vec2f(46.0, 5.0) + vec2f(0.0, v.local.y * 60.0 - time * 7.0), is_water);
        let inside = fract(cell) - 0.5;
        let wink = pow(max(sin(time * 3.0 + hash(floor(cell)) * 40.0), 0.0), 18.0) * step(0.80, hash(floor(cell) + 3.0));
        let star = max(0.0, 1.0 - length(inside * vec2f(2.2, 2.2))) * wink;
        color += frame.sun_color.rgb * smoothstep(0.25, 0.7, star) * 0.9 * shadow * (1.0 - foamy.x);
    }
    if !is_clay && (v.material == FOLIAGE || v.material == GRASS || v.material == CARD || v.material == BLADES) {
        // Leaves turned away from the sun let some of it through, yellower than it came.
        let behind = select(0.0, (1.0 - smoothstep(-0.55, 0.10, facing)) * smoothstep(0.0, 0.7, shadow + 0.25), is_card);
        let glow = pow(max(dot(-view, sun), 0.0), 3.0) * 0.35 * shadow;
        color += albedo * frame.sun_color.rgb * vec3f(1.05, 1.10, 0.55) * (glow + behind * 0.55) * open_sky;
    }
    if v.material != PUFF && !is_water { color += albedo * v.glow; }
    var lamplight = 0.0;
    var gleams = 0.0;
    for (var n = 0; n < 8; n++) {
        let strength = frame.lamps[n].w;
        if strength <= 0.0 { continue; }
        let way = frame.lamps[n].xyz - v.world;
        let gap = length(way);
        let near = saturate(1.0 - gap / frame.lamp_color.w);
        let lit_side = select(0.35 + 0.65 * smoothstep(-0.15, 0.45, dot(normal, way / max(gap, 0.01))),
                              0.8, is_card || v.material == PUFF);
        lamplight += near * near * lit_side * strength;
        if has_polish {
            let gleam = max(dot(normal, normalize(way / max(gap, 0.01) + view)), 0.0);
            gleams += pow(gleam, 26.0) * near * strength;
        }
    }
    if is_star {
        // Whoever plays walks from lamp to lamp, and keeps their colours between two of them.
        lamplight = min(lamplight, 0.30);
        gleams = min(gleams, 0.80);
    }
    if is_clay { color += frame.lamp_color.rgb * gleams * 0.16 * (1.0 - saturate(v.span)); }
    // Many lamps together never blind: the sum levels off.
    var lamps = albedo * frame.lamp_color.rgb * (1.0 - exp(-lamplight * 1.3)) * 0.95;
    // What is pale and well lit already takes less, or it would burn out.
    if is_clay { lamps *= 1.0 - 0.65 * saturate(dot(color, vec3f(0.3, 0.59, 0.11))); }
    color += lamps;

    if frame.light.w > 0.0 && !is_airborne && v.material != FAR {
        let bent = v.world.xz + (noise(v.world.xz * 0.6 + time * 0.15) - 0.5) * 0.9 + v.world.y * vec2f(0.35, 0.12);
        let net = gathered(bent * 0.62, time) * 0.75 + gathered(bent * 0.27 + 5.0, time * 0.8) * 0.45;
        let patches = 0.35 + 0.65 * smoothstep(0.30, 0.62, noise(v.world.xz * 0.16 - time * 0.05));
        let raised = select(smoothstep(0.05, 0.75, normal.y) + 0.10, 0.22, v.material == CAST);
        color += frame.sky_glow.rgb * (albedo * 0.7 + 0.3) * net * patches * raised * (0.25 + 0.75 * shadow) * frame.light.w;
    }

    let air = sky(-view);
    var haze = 1.0 - exp(-max(away - frame.fog.x, 0.0) * frame.fog.y);
    let t = saturate((v.world.y - frame.fog.z) / (frame.fog.w - frame.fog.z));
    let mist = t * t * (3.0 - 2.0 * t);
    haze = 1.0 - (1.0 - min(haze, 0.93)) * (1.0 - mist);
    if v.material == GLOW || is_woven { haze *= 0.6; }
    if v.material == PUFF { haze *= 0.32; }
    if v.material == FAR { haze *= 0.80; }
    color = mix(color, air, haze);

    let flat_normal = v.material == GRASS || v.material == ROPE || is_card || is_water || is_woven;
    let plain = select(normal, vec3f(0, 1, 0), flat_normal);
    let surface = select(f32(v.surface), -f32(v.surface), plain.z < 0.0);
    if holes {
        var fade = v.fade;
        if fade > 1.0 { fade = cutaway(v.world, view, v.fade - 1.0); }
        let part = (1u << u32(abs(fade) * 4.0 + 0.5)) - 1u;
        if fade != 0.0 { kept &= select(15u & ~part, part, fade > 0.0); }
    }
    return Painted(vec4f(color, 1), vec4f(plain.xy, 1.0 / v.clip.w, surface), kept);
}

@fragment fn scene_fragment(v: Varying) -> Solid {
    let pixel = shade(v, false);
    return Solid(pixel.color, pixel.shape);
}

@fragment fn holes_fragment(v: Varying) -> Painted {
    var paint = shade(v, true);
    // Keep partial coverage on a single-sample surface, including cutaways in front of a carrier.
    if !MULTISAMPLED {
        let pixel = vec2u(v.clip.xy) & vec2u(1);
        let sample = ((pixel.x ^ pixel.y) << 1u) | pixel.y;
        paint.kept = (paint.kept >> sample) & 1u;
    }
    return paint;
}

struct Screen {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn screen_vertex(@builtin(vertex_index) n: u32) -> Screen {
    let uv = vec2f(f32((n << 1u) & 2u), f32(n & 2u));
    return Screen(vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 1, 1), uv);
}

fn ray_through(uv: vec2f) -> vec3f {
    return frame.forward.xyz + frame.right.xyz * (uv.x * 2.0 - 1.0) + frame.above.xyz * (1.0 - uv.y * 2.0);
}

@fragment fn sky_fragment(v: Screen) -> Solid {
    let ray = normalize(ray_through(v.uv));
    var color = sky(ray);
    let lifted = normalize(vec3f(ray.x, ray.y + frame.sky_top.w, ray.z));
    let disk = smoothstep(0.9984, 0.9988, dot(lifted, frame.sun_seen.xyz));
    // Pale in the middle, and the colour of the light around it at the rim.
    let core = smoothstep(0.9986, 0.9998, dot(lifted, frame.sun_seen.xyz));
    let warm = frame.sky_glow.rgb / max(max(frame.sky_glow.r, frame.sky_glow.g), max(frame.sky_glow.b, 0.01));
    color = mix(color, mix(warm, vec3f(1.0, 0.95, 0.80), 0.35 + core * 0.55) * (1.22 + core * 0.30), disk * saturate(frame.sky_glow.w * 1.7));
    // High thin clouds: long soft strokes that lie nearly level.
    var plane = vec2f(atan2(lifted.x, -lifted.z) * 2.2 + frame.eye.x * 0.0015 + frame.eye.w * 0.004, lifted.y * 15.0);
    plane.y += sin(plane.x * 1.3) * 0.7 + plane.x * 0.5;
    let stroke = noise(vec2f(plane.x * 1.1, plane.y)) * 0.7 + noise(vec2f(plane.x * 2.6 + 9.0, plane.y * 1.9 + 4.0)) * 0.3;
    let veil = smoothstep(0.04, 0.24, lifted.y);
    color = mix(color, frame.cloud.rgb, smoothstep(0.52, 0.80, stroke) * 0.60 * veil);
    if frame.forward.w > 0.0 {
        let light = northern_lights(lifted) * frame.forward.w;
        color = color * (1.0 - saturate(light.g) * 0.45) + light;
    }
    if frame.light.w > 0.0 {
        // The surface from below folds into the distance.
        let high = max(lifted.y, 0.02);
        let roof = lifted.xz / high * 2.6 + frame.eye.x * 0.05;
        let net = gathered(roof * 0.9, frame.eye.w * 1.1) * 0.7 + gathered(roof * 0.42 + 3.0, frame.eye.w * 0.8) * 0.6;
        let near_top = smoothstep(0.13, 0.34, lifted.y);
        color += frame.sky_glow.rgb * near_top * (0.16 + 0.85 * net) * frame.light.w;
    }
    return Solid(vec4f(color, 1), vec4f(0.0, 0.0, FAR_AWAY, 0.0));
}
