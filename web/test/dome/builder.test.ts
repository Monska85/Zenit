// SPDX-License-Identifier: GPL-3.0-or-later

// The page's side of the build worker: one build at a time, and a failed build ends its worker so the next press
// starts a new one (docs/web/dome-generator-v1.md#the-page, item 9).

import { describe, expect, it } from "vitest";
import {
  BuildFailed,
  DomeBuilder,
  type BuildRequest,
  type WorkerLike,
  type WorkerReply,
} from "../../src/dome/page/builder";

class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: WorkerReply }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessageerror: ((event: unknown) => void) | null = null;
  posted: BuildRequest[] = [];
  terminated = false;
  postMessage(message: BuildRequest): void {
    this.posted.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(data: WorkerReply): void {
    this.onmessage?.({ data });
  }
}

const request = (): BuildRequest => ({ holes: [], text: "", font: new ArrayBuffer(4) });

function setup(): { builder: DomeBuilder; workers: FakeWorker[] } {
  const workers: FakeWorker[] = [];
  const builder = new DomeBuilder(() => {
    const w = new FakeWorker();
    workers.push(w);
    return w;
  });
  return { builder, workers };
}

describe("DomeBuilder", () => {
  it("reports each step and gives the file, keeping its worker for the next build", async () => {
    const { builder, workers } = setup();
    const steps: string[] = [];
    const running = builder.build(request(), (step) => steps.push(step));
    expect(builder.busy).toBe(true);
    const w = workers[0] as FakeWorker;
    w.reply({ type: "progress", step: "building" });
    w.reply({ type: "progress", step: "writing" });
    w.reply({ type: "done", stl: new Uint8Array([1, 2, 3]).buffer, ms: 12 });
    expect(await running!).toEqual({ stl: new Uint8Array([1, 2, 3]), workerMs: 12 });
    expect(steps).toEqual(["building", "writing"]);
    expect(builder.busy).toBe(false);
    expect(w.terminated).toBe(false);
    void builder.build(request(), () => {});
    expect(workers).toHaveLength(1);
  });

  it("does nothing on a second press while it builds", () => {
    const { builder, workers } = setup();
    void builder.build(request(), () => {});
    expect(builder.build(request(), () => {})).toBeNull();
    expect((workers[0] as FakeWorker).posted).toHaveLength(1);
  });

  it("sends a copy of the font, so the page keeps its own", () => {
    const { builder, workers } = setup();
    const r = request();
    void builder.build(r, () => {});
    const sent = (workers[0] as FakeWorker).posted[0] as BuildRequest;
    expect(sent.font).not.toBe(r.font);
    expect(sent.font.byteLength).toBe(4);
  });

  it.each([
    ["reports an error", (w: FakeWorker) => w.reply({ type: "error" })],
    ["throws", (w: FakeWorker) => w.onerror?.(new Event("error"))],
    ["sends a message it cannot read", (w: FakeWorker) => w.onmessageerror?.(new Event("messageerror"))],
  ])("ends a worker that %s, and the next press starts a new one", async (_name, fail) => {
    const { builder, workers } = setup();
    const running = builder.build(request(), () => {});
    fail(workers[0] as FakeWorker);
    await expect(running).rejects.toBeInstanceOf(BuildFailed);
    expect((workers[0] as FakeWorker).terminated).toBe(true);
    expect(builder.busy).toBe(false);
    const again = builder.build(request(), () => {});
    expect(workers).toHaveLength(2);
    (workers[1] as FakeWorker).reply({ type: "done", stl: new ArrayBuffer(84), ms: 1 });
    expect((await again!).stl.length).toBe(84);
  });

  it("fails when the worker cannot even start, and the next press tries a new one", async () => {
    let attempts = 0;
    let started: FakeWorker | null = null;
    const builder = new DomeBuilder(() => {
      attempts++;
      if (attempts === 1) throw new Error("no module workers");
      started = new FakeWorker();
      return started;
    });
    await expect(builder.build(request(), () => {})).rejects.toBeInstanceOf(BuildFailed);
    expect(builder.busy).toBe(false);
    const again = builder.build(request(), () => {});
    expect(attempts).toBe(2);
    (started as unknown as FakeWorker).reply({ type: "done", stl: new ArrayBuffer(84), ms: 1 });
    expect((await again!).stl.length).toBe(84);
  });
});
