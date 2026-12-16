// SPDX-License-Identifier: GPL-3.0-or-later

import { Download } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "../../ui/components/alert-dialog";
import { Button } from "../../ui/components/button";
import { Sentence, slot } from "../../ui/components/sentence";
import { DomeBuilder, type BuildRequest, type BuildStep, type WorkerLike } from "../page/builder";
import { formatNumber } from "./i18n";
import { MODEL_LINK } from "./model-link";

const makeWorker = (): WorkerLike =>
  new Worker(new URL("../worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

type Status =
  | { kind: "idle" }
  | { kind: "running"; step: BuildStep }
  | { kind: "done"; seconds: number; bytes: number; workerMs: number }
  | { kind: "failed" };

function save(bytes: Uint8Array, name: string): void {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "model/stl" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** "Download the STL": the build in a worker, its progress, the Moon dialog and the failure message. */
export function DownloadPanel({
  request,
  reason,
  fileName,
  moonWarning,
  onChangeTime,
}: {
  /** What to build, or null while the page cannot build yet (no sky, a text the font cannot engrave). */
  request: (() => BuildRequest) | null;
  /** Why the page cannot build yet, said under the button while it is disabled. */
  reason: string | null;
  fileName: string;
  /** The Moon warning sentence when the Moon is asked for but not on the dome. */
  moonWarning: string | null;
  onChangeTime: () => void;
}) {
  const { t } = useTranslation("dome");
  const builder = useRef<DomeBuilder | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [askMoon, setAskMoon] = useState(false);
  const reasonId = useId();
  const why = request === null ? reason : null;

  useEffect(() => {
    const b = new DomeBuilder(makeWorker);
    builder.current = b;
    return () => b.end();
  }, []);

  const start = (): void => {
    const b = builder.current;
    if (!b || b.busy || request === null) return;
    const begun = performance.now();
    const running = b.build(request(), (step) => setStatus({ kind: "running", step }));
    if (running === null) return;
    setStatus({ kind: "running", step: "building" });
    running.then(
      ({ stl, workerMs }) => {
        try {
          save(stl, fileName);
        } catch {
          // The file could not be handed to the browser: the same failure, and the next press starts afresh
          b.end();
          setStatus({ kind: "failed" });
          return;
        }
        setStatus({ kind: "done", seconds: (performance.now() - begun) / 1000, bytes: stl.length, workerMs });
      },
      () => setStatus({ kind: "failed" }),
    );
  };

  const busy = status.kind === "running";
  return (
    <div className="flex flex-col gap-2">
      <Button
        onClick={() => (moonWarning !== null ? setAskMoon(true) : start())}
        disabled={request === null}
        aria-disabled={busy || undefined}
        aria-describedby={why ? reasonId : undefined}
        data-testid="download"
      >
        <Download aria-hidden className="size-5" />
        {t("download.button")}
      </Button>
      {why && (
        <p id={reasonId} className="text-sm font-medium" data-testid="download-reason">
          {why}
        </p>
      )}
      <p
        role="status"
        className="text-sm"
        data-testid="build-status"
        // The worker's own time, for the performance test (e2e/dome-performance.spec.ts)
        data-worker-ms={status.kind === "done" ? Math.round(status.workerMs) : undefined}
      >
        {status.kind === "running"
          ? t(status.step === "building" ? "download.building" : "download.writing")
          : status.kind === "done"
            ? t("download.done", {
                seconds: formatNumber(status.seconds, { maximumFractionDigits: 1 }),
                size: formatNumber(status.bytes / 1_000_000, { maximumFractionDigits: 1 }),
              })
            : ""}
      </p>
      {status.kind === "failed" && (
        <p role="alert" className="text-sm font-medium text-danger" data-testid="build-failed">
          {t("download.failed")}
        </p>
      )}
      <p className="text-sm text-muted-foreground">{t("download.print")}</p>
      <p className="text-sm">
        <Sentence
          text={t("model.onlyDome", { parts: slot("parts") })}
          parts={{
            parts: (
              <a className="font-medium text-primary underline" {...MODEL_LINK}>
                {t("model.parts")}
              </a>
            ),
          }}
        />
      </p>
      <AlertDialog open={askMoon} onOpenChange={setAskMoon}>
        <AlertDialogContent>
          <AlertDialogTitle className="mb-2 text-lg font-semibold">{t("moon.dialogTitle")}</AlertDialogTitle>
          <AlertDialogDescription className="mb-4 text-base">{moonWarning}</AlertDialogDescription>
          <div className="flex flex-wrap justify-end gap-2">
            <AlertDialogCancel asChild>
              <Button
                variant="outline"
                onClick={(event) => {
                  event.preventDefault();
                  setAskMoon(false);
                  // After the dialog has returned the focus to the button, the time field takes it
                  setTimeout(onChangeTime, 0);
                }}
              >
                {t("moon.changeTime")}
              </Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button onClick={start}>{t("moon.withoutMoon")}</Button>
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
