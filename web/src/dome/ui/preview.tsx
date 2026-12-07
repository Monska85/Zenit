// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Fold } from "./fold";
import { formatList } from "./i18n";
import type { Hole } from "../holes/date";
import { drawCeiling } from "../page/ceiling";
import type { SkyResult } from "../page/sky";

/** The holes as text: type, name, center and diameter in mm to 4 decimals, one per line. */
const holeList = (holes: readonly Hole[]): string =>
  holes
    .map((h) => [h.type, h.name, h.x.toFixed(4), h.y.toFixed(4), h.z.toFixed(4), h.diam.toFixed(4)].join(","))
    .join("\n");

export type MoonOff = "below-horizon" | "too-low" | "too-high";

/**
 * The words under the preview: one short line (holes, constellations, the planets and the Moon by name) and the full
 * counts for the fold under it (stars, stars in the constellations, stars left out or above the top, the constellations
 * by name).
 */
export function useCounts(sky: SkyResult | null): { line: string; details: string; figures: string } {
  const { t } = useTranslation("dome");
  if (sky === null) return { line: "", details: "", figures: "" };
  const stars = sky.holes.filter((h) => h.type === "star");
  // The planets in the hole list's order, then the Moon
  const bodies = sky.holes.filter((h) => h.type === "planet").map((h) => t(`names.${h.name}` as "names.Venus"));
  if (sky.holes.some((h) => h.type === "moon")) bodies.push(t("names.Moon"));
  const line = [t("counts.holes", { count: sky.holes.length })];
  if (sky.figures.length > 0) line.push(t("counts.constellations", { count: sky.figures.length }));
  if (bodies.length > 0) line.push(formatList(bodies));
  const details = [
    t("counts.stars", { count: stars.length }),
    t("counts.figureStars", { count: stars.filter((h) => h.figure !== "").length }),
  ];
  if (sky.dropped > 0) details.push(t("counts.dropped", { count: sky.dropped }));
  if (sky.aboveMax > 0) details.push(t("counts.aboveMax", { count: sky.aboveMax }));
  const figures =
    sky.figures.length > 0
      ? t("counts.figures", { names: formatList(sky.figures.map((f) => t(`figures.${f}` as "figures.Orion"))) })
      : "";
  return { line: line.join(" · "), details: details.join(", "), figures };
}

/** The ceiling, redrawn after every change, with its counts line and its text alternative. */
export function Preview({
  sky,
  preset,
  moonWarning,
  placeholder,
}: {
  sky: SkyResult | null;
  preset: boolean;
  moonWarning: string | null;
  placeholder: string | null;
}) {
  const { t, i18n } = useTranslation("dome");
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(320);
  const { line, details, figures } = useCounts(sky);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize(Math.max(200, Math.floor(entry.contentRect.width)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    const ratio = window.devicePixelRatio || 1;
    element.width = Math.round(size * ratio);
    element.height = Math.round(size * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const holes: readonly Hole[] = sky?.holes ?? [];
    drawCeiling(ctx, size, holes, {
      side: preset ? 5 : 4,
      presetColors: preset,
      figures: sky?.figures ?? [],
      labels: {
        north: t("directions.north"),
        south: t("directions.south"),
        east: t("directions.east"),
        west: t("directions.west"),
        name: (key) => t([`names.${key}`, `figures.${key}`] as unknown as ["names.Venus"]),
      },
    });
    // The language is a dependency: the labels follow it
  }, [sky, preset, size, t, i18n.language]);

  const alternative =
    placeholder ?? [t("preview.alt"), line, details, figures, moonWarning ?? ""].filter((p) => p).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="relative w-full overflow-hidden rounded-2xl">
        <canvas
          ref={canvas}
          role="img"
          aria-label={alternative}
          data-testid="preview"
          // The hole list the preview draws, for the end-to-end check that the browser computes Node's holes
          data-holes={holeList(sky?.holes ?? [])}
          style={{ width: size, height: size }}
          className="block"
        />
        {placeholder !== null && (
          // Over the empty ceiling, in its middle; the canvas's label says the same to a screen reader
          <p
            aria-hidden
            className="absolute inset-0 flex items-center justify-center p-10 text-center text-base font-medium text-white/90"
            data-testid="preview-placeholder"
          >
            {placeholder}
          </p>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{t("preview.caption")}</p>
      {placeholder === null && (
        <div className="text-sm" data-testid="counts">
          <p className="text-base font-medium">{line}</p>
          {moonWarning && <p className="font-medium">{moonWarning}</p>}
          <Fold summary={t("preview.details")} summaryClassName="font-medium" testId="counts-details">
            <p>{details}</p>
            {figures && <p className="mt-1">{figures}</p>}
          </Fold>
        </div>
      )}
    </div>
  );
}
