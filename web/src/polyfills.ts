/* What older WebKit lacks, loaded first in the page (main.tsx) and in pdf.js's worker (reader/pdfWorker.ts), which runs apart and gets nothing from the page. The app's window is the Mac's own WebKit; on Safari 16.4 and 17.0 engines pdf.js 6 stopped the app from loading (Promise.withResolvers, Safari 17.4), a paper from opening (AbortSignal.any, Safari 17.4; for await over a ReadableStream) and its pages from drawing (ArrayBuffer.prototype.transferToFixedLength, Safari 17.4; in the worker also URL.parse, iterator helpers, Map.prototype.getOrInsertComputed, Math.sumPrecise, Uint8Array base64). core-js fills in the language and URL; the two web APIs core-js does not cover are filled in below. ImageDecoder and Float16Array are left alone: pdf.js tests for them before use (spec/app/desktop.md). */
import "core-js/actual";

const promise = Promise as PromiseConstructor & { withResolvers?: unknown };
if (typeof promise.withResolvers !== "function") {
  Object.defineProperty(Promise, "withResolvers", {
    configurable: true,
    writable: true,
    value: function withResolvers<T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const made = new Promise<T>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      return { promise: made, resolve, reject };
    },
  });
}

const signals = AbortSignal as typeof AbortSignal & { any?: unknown };
if (typeof signals.any !== "function") {
  Object.defineProperty(AbortSignal, "any", {
    configurable: true,
    writable: true,
    value: function any(given: AbortSignal[]): AbortSignal {
      const controller = new AbortController();
      for (const signal of given) {
        if (signal.aborted) {
          controller.abort(signal.reason);
          return controller.signal;
        }
      }
      for (const signal of given) {
        signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true, signal: controller.signal });
      }
      return controller.signal;
    },
  });
}

const streams = ReadableStream.prototype as ReadableStream & { values?: unknown; [Symbol.asyncIterator]?: unknown };
if (typeof streams[Symbol.asyncIterator] !== "function") {
  const values = async function* <T>(this: ReadableStream<T>, options?: { preventCancel?: boolean }): AsyncGenerator<T> {
    const reader = this.getReader();
    let finished = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          finished = true;
          return;
        }
        yield value;
      }
    } finally {
      if (!finished && !options?.preventCancel) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  };
  Object.defineProperty(ReadableStream.prototype, "values", { configurable: true, writable: true, value: values });
  Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, { configurable: true, writable: true, value: values });
}

export {};
