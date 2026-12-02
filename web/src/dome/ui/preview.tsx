// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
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

/** The words of the counts line: holes, stars, figure stars, planets by name, the Moon, the stars left out. */
export function useCounts(sky: SkyResult | null): { line: string; figures: string } {
  const { t } = useTranslation("dome");
  if (sky === null) return { line: "", figures: "" };
  const stars = sky.holes.filter((h) => h.type === "star");
  const planets = sky.holes.filter((h) => h.type === "planet").map((h) => t(`names.${h.name}` as "names.Venus"));
  const parts = [
    t("counts.holes", { count: sky.holes.length }),
    t("counts.stars", { count: stars.length }),
    t("counts.figureStars", { count: stars.filter((h) => h.figure !== "").length }),
  ];
  if (planets.length > 0) parts.push(t("counts.planets", { count: planets.length, names: formatList(planets) }));
  if (sky.holes.some((h) => h.type === "moon")) parts.push(t("counts.moon"));
  if (sky.dropped > 0) parts.push(t("counts.dropped", { count: sky.dropped }));
  if (sky.aboveMax > 0) parts.push(t("counts.aboveMax", { count: sky.aboveMax }));
  const figures =
    sky.figures.length > 0
      ? t("counts.figures", { names: formatList(sky.figures.map((f) => t(`figures.${f}` as "figures.Orion"))) })
      : "";
  return { line: parts.join(", "), figures };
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
  const { line, figures } = useCounts(sky);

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

  const alternative = placeholder ?? [t("preview.alt"), line, figures, moonWarning ?? ""].filter((p) => p).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="w-full overflow-hidden rounded-2xl">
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
      </div>
      {placeholder !== null ? (
        <p className="text-base text-muted-foreground">{placeholder}</p>
      ) : (
        <div className="text-sm" data-testid="counts">
          <p>{line}</p>
          {figures && <p>{figures}</p>}
          {moonWarning && <p className="font-medium">{moonWarning}</p>}
        </div>
      )}
    </div>
  );
}
