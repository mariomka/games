// Every file of a build lies beside this one.
export async function fetchFile(name, options) {
    const response = await fetch(new URL(name, import.meta.url), options);
    if (!response.ok) throw Error(name + " (" + response.status + ")");
    return response;
}

// Keep compiling as the bytes arrive. Only a gap in the stream counts towards a stalled startup.
export async function downloadWasm(listen, progress) {
    const response = await fetchFile("game.wasm", listen);
    const stream = response.body.pipeThrough(new TransformStream({
        transform(bytes, out) {
            progress();
            out.enqueue(bytes);
        },
    }));
    return new Response(stream, {headers: response.headers});
}
