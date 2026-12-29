// A worker that answers questions one by one. `answer` runs in it, and `hire` in the page.

export function hire(url) {
    const worker = new Worker(url, {type: "module"});
    const jobs = new Map();
    let serial = 0, broken;
    worker.onmessage = ({data: {id, made, error}}) => {
        const job = jobs.get(id);
        if (!job) return made?.close?.();
        jobs.delete(id);
        if (error) job.reject(Error(error));
        else job.resolve(made);
    };
    worker.onerror = worker.onmessageerror = event => {
        broken = Error(event.message ?? "Worker failed to load");
        for (const {reject} of jobs.values()) reject(broken);
        jobs.clear();
    };
    const ask = (job, signal) => new Promise((resolve, reject) => {
        if (broken) throw broken;
        const id = ++serial;
        jobs.set(id, {resolve, reject});
        signal?.addEventListener("abort", () => {
            if (!jobs.delete(id)) return;
            reject(signal.reason);
            worker.postMessage({id, cancel: true});
        }, {once: true});
        worker.postMessage({id, ...job});
    });
    return {ask, dismiss: () => worker.terminate()};
}
