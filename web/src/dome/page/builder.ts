// SPDX-License-Identifier: GPL-3.0-or-later

// The page's side of the build worker (docs/web/dome-generator-v1.md#the-page, item 9). One build at a time. A failed
// build (the worker reports an error, throws, cannot read a message, or stops) ends the worker, so its memory is
// released, and the next build starts a new one.

import type { HoleSpec } from "../geometry/build";

export interface BuildRequest {
  holes: HoleSpec[];
  text: string;
  /** The font file; the worker parses it. Copied, not moved, so the page keeps its own. */
  font: ArrayBuffer;
}

export type BuildStep = "building" | "writing";

/** What the worker sends back; `ms` is the worker's own time for the build, from the request to the file. */
export type WorkerReply =
  { type: "progress"; step: BuildStep } | { type: "done"; stl: ArrayBuffer; ms: number } | { type: "error" };

export interface BuildResult {
  stl: Uint8Array;
  /** The worker's own time, milliseconds. */
  workerMs: number;
}

/** The few parts of a Worker the builder uses, so the tests can give it a fake one. */
export interface WorkerLike {
  postMessage(message: BuildRequest): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerReply }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onmessageerror: ((event: unknown) => void) | null;
}

export class BuildFailed extends Error {
  constructor() {
    super("the dome could not be built");
  }
}

export class DomeBuilder {
  private worker: WorkerLike | null = null;
  private running = false;

  constructor(private readonly makeWorker: () => WorkerLike) {}

  get busy(): boolean {
    return this.running;
  }

  /** Builds the STL. Rejects with BuildFailed when the build fails; a second call while one runs returns null. */
  build(request: BuildRequest, onStep: (step: BuildStep) => void): Promise<BuildResult> | null {
    if (this.running) return null;
    this.running = true;
    return new Promise<BuildResult>((resolve, reject) => {
      let worker: WorkerLike;
      const fail = (): void => {
        this.end();
        reject(new BuildFailed());
      };
      try {
        worker = this.worker ??= this.makeWorker();
      } catch {
        fail();
        return;
      }
      worker.onmessage = ({ data }) => {
        if (data.type === "progress") onStep(data.step);
        else if (data.type === "done") {
          this.running = false;
          resolve({ stl: new Uint8Array(data.stl), workerMs: data.ms });
        } else fail();
      };
      worker.onerror = fail;
      worker.onmessageerror = fail;
      try {
        worker.postMessage({ ...request, font: request.font.slice(0) });
      } catch {
        fail();
      }
    });
  }

  /** Ends the worker and frees its memory. */
  end(): void {
    this.worker?.terminate();
    this.worker = null;
    this.running = false;
  }
}
