// The thread that runs prose/worker.js, which is written for a browser, and the function that starts it.
import { readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

/** The thread in the form of a browser's Worker. What it says before anybody listens waits for `flush`. */
export function startWorker(cache) {
  const worker = new Worker(import.meta.filename, { workerData: cache });
  const early = [];
  const adapter = { onmessage: null, onerror: null, postMessage: (data) => worker.postMessage(data), terminate: () => void worker.terminate() };
  const tell = (name) => (data) => (adapter[name] ? adapter[name]({ data }) : early.push([name, data]));
  worker.on("message", tell("onmessage"));
  worker.on("error", tell("onerror"));
  adapter.flush = () => early.splice(0).forEach(([name, data]) => adapter[name]({ data }));
  return adapter;
}

if (!isMainThread) {
  if (workerData) nodeModule.enableCompileCache(workerData);
  const read = (name) => readFileSync(new URL(`prose/${name}.json`, import.meta.url), "utf8");
  // Most rules are off as delivered. They are in a file of their own, with null in the place of each other rule.
  let whole = false;
  const rulesOf = (name) => {
    if (!whole) return read(name);
    const on = read(name).slice(2, -3).split(",\n");
    let next = 0;
    return read(`${name}.off`).replace(/^null/gm, () => on[next++]);
  };
  // A language that no text needs is never read.
  const rules = Object.defineProperties({}, {
    any: { enumerable: true, get: () => read("any") },
    en: { enumerable: true, get: () => rulesOf("en") },
    de: { enumerable: true, get: () => rulesOf("de") },
  });
  globalThis.onmessage = null;
  globalThis.postMessage = (message) => parentPort.postMessage(message);
  await import("./prose/worker.js");
  parentPort.on("message", (data) => {
    if (data.rules) whole = Object.values(data.state).includes(true);
    if (data.list) whole = true;
    globalThis.onmessage({ data: data.rules ? { ...data, rules } : data });
  });
}
