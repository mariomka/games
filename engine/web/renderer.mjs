import { geometry, sorter, uniforms, vertexLayout } from "./geometry.mjs";
import { Frame } from "./layout.mjs";

const hdr = "rgba16float", rgba = "rgba8unorm", depth = "depth32float";
const render = GPUTextureUsage.RENDER_ATTACHMENT;
const sampled = GPUTextureUsage.TEXTURE_BINDING;
const painted = render | sampled | GPUTextureUsage.COPY_DST;
const linear = {minFilter: "linear", magFilter: "linear"};
const mip = {...linear, mipmapFilter: "linear"};
const plus = {srcFactor: "one", dstFactor: "one"};

async function pipelines(device, module, format, buffers, samples) {
    const shadow = {
        format: depth, depthWriteEnabled: true, depthCompare: "less",
        depthBias: 1, depthBiasSlopeScale: 2, depthBiasClamp: 0.01,
    };
    const solid = {format: depth, depthWriteEnabled: true, depthCompare: "less"};
    const surface = [{format: hdr}, {format: hdr}];
    const scene = {depthStencil: solid, multisample: {count: samples}, primitive: {cullMode: "back"}};
    const over = compare => ({
        ...scene, depthStencil: {...solid, depthWriteEnabled: false, depthCompare: compare},
    });
    function make(name, vertex, targets, options = {}) {
        const description = {
            label: name, layout: "auto",
            vertex: {module, entryPoint: vertex + "_vertex", buffers: vertex === "screen" ? [] : buffers},
            ...options,
        };
        if (targets) description.fragment = {module, entryPoint: name + "_fragment", targets};
        return device.createRenderPipelineAsync(description).then(pipeline => [name, pipeline]);
    }
    const screen = (name, format, blend) => make(name, "screen", [{format, blend}]);
    return Object.fromEntries(await Promise.all([
        make("shade", "shade", null, {depthStencil: shadow}),
        make("shade_cut", "shade_cut", [], {depthStencil: shadow}),
        make("scene", "scene", surface, scene),
        make("holes", "scene", surface, scene),
        make("ghost", "ghost", [{format: hdr}, {format: hdr, writeMask: 0}], over("greater")),
        make("sky", "screen", surface, {...over("less-equal"), primitive: {}}),
        screen("mip", rgba), screen("bright", hdr), screen("contact", rgba),
        screen("shrink", hdr), screen("grow", hdr, {color: plus, alpha: plus}), screen("finish", format),
    ]));
}

function binding(device, pipeline, resources) {
    const entries = Object.entries(resources).map(([slot, resource]) => ({binding: +slot, resource}));
    const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries});
    return pass => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
    };
}

function screen(encoder, bind, view, add = false) {
    const pass = encoder.beginRenderPass({
        colorAttachments: [{view, storeOp: "store", loadOp: add ? "load" : "clear"}],
    });
    bind(pass);
    pass.draw(3);
    pass.end();
}

// Reserve transparent layer zero in the arrays. The one-layer panorama needs no padding.
function paintings(device, width, height, layers) {
    return device.createTexture({
        size: [width, height, layers], format: rgba, usage: painted | GPUTextureUsage.COPY_SRC,
        mipLevelCount: Math.floor(Math.log2(Math.max(width, height))) + 1,
    });
}

// Mips are generated on the GPU once, using one layer and level per view.
function paint(device, pipe, filter, texture, layer, bitmap) {
    const view = level => texture.createView({
        dimension: "2d", baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: level, mipLevelCount: 1,
    });
    device.queue.copyExternalImageToTexture({source: bitmap},
        {texture, origin: [0, 0, layer], premultipliedAlpha: true}, [texture.width, texture.height]);
    const encoder = device.createCommandEncoder();
    let previous = view(0);
    for (let level = 1; level < texture.mipLevelCount; level++) {
        const output = view(level);
        screen(encoder, binding(device, pipe.mip, {7: filter, 8: previous}), output);
        previous = output;
    }
    device.queue.submit([encoder.finish()]);
}

function targets(device, pipe, width, height, uniform, filter, samples) {
    const textures = [];
    function make(format, usage = render | sampled, sampleCount = 1) {
        const texture = device.createTexture({size: [width, height], format, usage, sampleCount});
        textures.push(texture);
        return texture.createView();
    }
    function half() {
        width = Math.max(1, width >> 1);
        height = Math.max(1, height >> 1);
    }
    const scene = make(hdr), shapes = make(hdr, render | sampled, samples);
    const z = make(depth, render, samples);
    const color = samples === 1 ? {view: scene, storeOp: "store"}
        : {view: make(hdr, render, samples), resolveTarget: scene, storeOp: "discard"};
    const overlay = device.createTexture({size: [width, height], format: rgba, usage: painted});
    textures.push(overlay);
    const pass = {
        colorAttachments: [
            {...color, loadOp: "clear"},
            {view: shapes, storeOp: "store", loadOp: "clear"},
        ],
        depthStencilAttachment: {view: z, depthStoreOp: "discard", depthLoadOp: "clear", depthClearValue: 1},
    };
    half();
    const contact = make(rgba), glows = [make(hdr)];
    const contactPass = binding(device, pipe.contact, {0: uniform, 9: shapes});
    const bright = binding(device, pipe.bright, {0: uniform, 7: filter, 8: scene});
    const down = [], up = [];
    for (let i = 1; i < 6; i++) {
        half();
        glows.push(make(hdr));
        down[i] = binding(device, pipe.shrink, {7: filter, 8: glows[i - 1]});
        up[i] = binding(device, pipe.grow, {7: filter, 8: glows[i]});
    }
    const finish = binding(device, pipe.finish, {
        0: uniform, 7: filter, 8: scene, 9: shapes, 10: overlay.createView(), 11: contact, 12: glows[0],
    });
    function composite(encoder, output) {
        screen(encoder, contactPass, contact);
        screen(encoder, bright, glows[0]);
        for (let i = 1; i < glows.length; i++) screen(encoder, down[i], glows[i]);
        for (let i = glows.length - 1; i > 0; i--) screen(encoder, up[i], glows[i - 1], true);
        screen(encoder, finish, output);
    }
    return {pass, composite, overlay, destroy: () => textures.forEach(texture => texture.destroy())};
}

export async function renderer(canvas, device, memory, source, phone) {
    const context = canvas.getContext("webgpu");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({device, format, alphaMode: "opaque"});
    const module = device.createShaderModule({code: await source});
    const samples = phone ? 1 : 4;
    const pipe = await pipelines(device, module, format, vertexLayout(phone), samples);
    const uniform = {buffer: uniforms(device)};
    const filter = device.createSampler(linear);
    const side = phone ? 1024 : 4096;
    const shadow = device.createTexture({size: [side, side], format: depth, usage: sampled | render}).createView();
    const shadows = {
        colorAttachments: [],
        depthStencilAttachment: {view: shadow, depthStoreOp: "store", depthLoadOp: "clear", depthClearValue: 1},
    };
    const edge = device.createSampler({...mip, maxAnisotropy: 4});
    const repeating = device.createSampler({...mip, addressModeU: "repeat", addressModeV: "repeat", maxAnisotropy: 8});
    const comparison = device.createSampler({...linear, compare: "less-equal"});
    const shade = binding(device, pipe.shade, {0: uniform});
    const sky = binding(device, pipe.sky, {0: uniform});
    const ghost = binding(device, pipe.ghost, {0: uniform});
    const order = sorter();
    const crumbs = device.createBuffer({size: 4, usage: GPUBufferUsage.COPY_DST});
    // The landscape that is ready before its time, and what is left of the last one. Letting go of
    // all of it at once would take too long for one frame.
    let target, shown, waiting;
    const leaving = [];

    // Pipelines, the shadow map and screen-sized attachments outlive a landscape. Each one brings its
    // own buffers and paintings, so the next can fill up while this one is on the screen.
    function landscape(parcel, layers) {
        const sides = phone ? [512, 256] : [1024, 512];
        const mesh = geometry(device, parcel);
        // A game without paintings only needs something to bind.
        const [large, small] = layers.map((count, n) => paintings(device, count ? sides[n] : 1, count ? sides[n] : 1, count + 1));
        let panorama;
        function place(array, n, bitmap) {
            if (array === "panorama") {
                panorama = paintings(device, bitmap.width, bitmap.height, 1);
                paint(device, pipe, filter, panorama, 0, bitmap);
            } else paint(device, pipe, filter, array === "large" ? large : small, n + 1, bitmap);
        }
        function finish() {
            const wide = (panorama ?? large).createView({dimension: "2d", arrayLayerCount: 1});
            const layered = texture => texture.createView({dimension: "2d-array"});
            const cards = {0: uniform, 1: layered(large), 2: layered(small), 3: edge, 13: wide};
            const paints = {...cards, 4: repeating, 5: shadow, 6: comparison};
            made.cut = binding(device, pipe.shade_cut, cards);
            made.scene = binding(device, pipe.scene, paints);
            made.holes = binding(device, pipe.holes, paints);
            waiting = made;
        }
        const textures = () => [large, small, panorama].filter(Boolean);
        const owned = () => [...mesh.buffers(), ...textures()];
        // The system takes memory the GPU has not used for a while out of its reach, and the first
        // frame of a map would wait for all of it to come back.
        function touch(encoder) {
            for (const buffer of mesh.buffers()) encoder.copyBufferToBuffer(buffer, 0, crumbs, 0, 4);
            for (const texture of textures()) encoder.copyTextureToBuffer({texture}, {buffer: crumbs}, [1, 1]);
        }
        function destroy() {
            if (waiting === made) waiting = undefined;
            for (const each of owned()) each.destroy();
        }
        const made = {mesh, writes: mesh.writes, place, finish, touch, destroy, owned};
        return made;
    }

    function show(next) {
        if (shown) leaving.push(...shown.owned());
        shown = next;
        waiting = undefined;
    }

    // For when two landscapes do not fit. The last picture stays on the canvas.
    function release() {
        shown?.destroy();
        shown = undefined;
        for (const each of leaving.splice(0)) each.destroy();
    }

    function resize() {
        target?.destroy();
        target = targets(device, pipe, canvas.width, canvas.height, uniform, filter, samples);
    }

    function write(page) {
        device.queue.copyExternalImageToTexture({source: page}, {texture: target.overlay, premultipliedAlpha: true},
            [page.width, page.height]);
    }

    function draw(frame, instances, count, draws, length) {
        if (!shown) return 1;
        const {mesh, cut, scene, holes} = shown;
        const bytes = memory();
        const encoder = device.createCommandEncoder();
        leaving.shift()?.destroy();
        waiting?.touch(encoder);
        device.queue.writeBuffer(uniform.buffer, 0, bytes, frame, Frame.bytes);
        mesh.update(bytes, instances, count);
        const list = order.sort(bytes, draws, length);
        const sun = encoder.beginRenderPass(shadows);
        mesh.bind(sun);
        shade(sun);
        mesh.draw(sun, list, order.shade);
        cut(sun);
        mesh.draw(sun, list, order.cut);
        sun.end();
        const view = encoder.beginRenderPass(target.pass);
        mesh.bind(view);
        scene(view);
        mesh.draw(view, list, order.solid);
        ghost(view);
        mesh.draw(view, list, order.ghost);
        scene(view);
        mesh.draw(view, list, order.ghost);
        holes(view);
        mesh.draw(view, list, order.holes);
        sky(view);
        view.draw(3);
        view.end();
        target.composite(encoder, context.getCurrentTexture().createView());
        device.queue.submit([encoder.finish()]);
        return 1;
    }

    return {landscape, show, release, draw, resize, write};
}
