// SPDX-License-Identifier: GPL-3.0-or-later

// The generator's page (docs/web/dome-generator-v1.md#the-page): the inputs on the left, the preview and the download
// on the right on a wide screen, one column on a phone. Nothing the person enters is stored or put in the address.

import { ExternalLink, Sparkles } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/components/button";
import { Card, CardTitle } from "../../ui/components/card";
import { ChoiceGroup } from "../../ui/components/choice";
import { Slider } from "../../ui/components/slider";
import { SwitchField } from "../../ui/components/switch";
import { checkText, textWidth, type TextProblem } from "../geometry/text";
import type { Hole } from "../holes/date";
import { PRESETS, type Hemisphere } from "../holes/preset";
import { DATE_FORMATS, formatDate, type DateFormat } from "../page/date-format";
import type { LoadedFont } from "../page/font";
import {
  FIRST_DATE,
  LAST_DATE,
  dateInRange,
  isoDate,
  localToUtc,
  offsetLabel,
  parseDate,
  parseTime,
  today,
  type Instant,
} from "../page/local-time";
import type { SkyInput, SkyResult } from "../page/sky";
import { DownloadPanel } from "./download";
import { Fold } from "./fold";
import { formatNumber } from "./i18n";
import { DomeMenu } from "./menu";
import { MODEL_LINK } from "./model-link";
import { PlaceField, type Place } from "./place";
import { Preview, type MoonOff } from "./preview";
import { PrivacyNote, Sources } from "./privacy";
import { TextField } from "./text-field";

type Sky = "date" | Hemisphere;

type Waiting = "failed" | "noPlace" | "looking" | "noZone" | "badDate" | "drawing";

/** What the preview says for each reason it has no sky to draw. */
const PLACEHOLDERS = {
  failed: "preview.failed",
  noPlace: "preview.noPlace",
  looking: "preview.loading",
  noZone: "preview.noZone",
  badDate: "preview.badDate",
  drawing: "preview.loading",
} as const;

const FAINTEST = { min: 3.0, max: 6.0, step: 0.1, withFigures: 5.0, without: 5.5 };

const browserLocale = (): string => navigator.languages?.[0] ?? navigator.language ?? "en";

const field = "block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base";

export function DomePage() {
  const { t, i18n } = useTranslation("dome");
  const [sky, setSky] = useState<Sky>("date");
  const [place, setPlace] = useState<Place | null>(null);
  const [dateText, setDateText] = useState(() => isoDate(today()));
  const [timeText, setTimeText] = useState("21:00");
  const [planets, setPlanets] = useState(true);
  const [moon, setMoon] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const [magTouched, setMagTouched] = useState<number | null>(null);
  const [format, setFormat] = useState<DateFormat>("browser");
  const [ownText, setOwnText] = useState<string | null>(null);
  const [font, setFont] = useState<LoadedFont | null>(null);
  const [fontFailed, setFontFailed] = useState(false);
  const [result, setResult] = useState<{ input: SkyInput; sky: SkyResult } | null>(null);
  // The input whose sky could not be computed, if any
  const [failedInput, setFailedInput] = useState<SkyInput | null>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const dateId = useId();
  const timeId = useId();

  const magLimit = magTouched ?? (highlight ? FAINTEST.withFigures : FAINTEST.without);
  const preset = sky !== "date";
  // A date outside the page's range is no date
  const date = useMemo(() => {
    const d = parseDate(dateText);
    return d !== null && dateInRange(d) ? d : null;
  }, [dateText]);
  const time = useMemo(() => parseTime(timeText), [timeText]);

  const instant: Instant | null = useMemo(
    () => (place?.zone && date && time ? localToUtc(date, time, place.zone) : null),
    [place, date, time],
  );

  // The font is loaded at once: the text field measures with it. A failure says so and can be tried again.
  const loadTheFont = (): void => {
    setFontFailed(false);
    import("../page/font").then((m) => m.loadFont()).then(setFont, () => setFontFailed(true));
  };
  useEffect(() => {
    import("../page/font").then((m) => m.loadFont()).then(setFont, () => setFontFailed(true));
  }, []);

  const skyInput: SkyInput | null = useMemo(() => {
    if (preset) return { kind: "preset", hemisphere: sky };
    if (!place || !instant) return null;
    return {
      kind: "date",
      utcMs: instant.utcMs,
      latitude: place.latitude,
      longitude: place.longitude,
      planets,
      moon,
      highlight,
      magLimit,
    };
  }, [preset, sky, place, instant, planets, moon, highlight, magLimit]);

  useEffect(() => {
    if (skyInput === null) return;
    let live = true;
    import("../page/sky")
      .then((m) => m.computeSky(skyInput))
      .then(
        (s) => live && setResult({ input: skyInput, sky: s }),
        () => live && setFailedInput(skyInput),
      );
    return () => {
      live = false;
    };
  }, [skyInput]);

  const shown = skyInput !== null && result !== null && result.input === skyInput ? result.sky : null;
  // While the same sky is computed again (a switch or the slider moved), the last one stays on screen; another place,
  // instant or sky kind shows nothing until its own sky is ready
  const sameSky = (a: SkyInput, b: SkyInput): boolean =>
    a.kind === "preset"
      ? b.kind === "preset" && a.hemisphere === b.hemisphere
      : b.kind === "date" && a.utcMs === b.utcMs && a.latitude === b.latitude && a.longitude === b.longitude;
  const drawn = shown ?? (skyInput !== null && result !== null && sameSky(result.input, skyInput) ? result.sky : null);

  // The text: the date in the chosen format (or the preset's name) until the person writes their own
  const language = i18n.language;
  const formats = useMemo(
    () =>
      date === null
        ? null
        : (Object.fromEntries(DATE_FORMATS.map((f) => [f, formatDate(date, f, browserLocale(), language)])) as Record<
            DateFormat,
            string
          >),
    [date, language],
  );
  const defaultText = preset ? PRESETS[sky].text : (formats?.[format] ?? "");
  const text = ownText ?? defaultText;
  const checked: { text: string; problem: TextProblem | null } | null = font ? checkText(font.font, text) : null;
  const width =
    font && checked && checked.problem?.kind !== "missing-glyph" ? textWidth(font.font, checked.text) : null;

  const moonOff: MoonOff | null = !preset && moon && shown?.moon?.off ? shown.moon.off : null;
  const moonWarning = moonOff === null ? null : t(`moon.${moonOff}`);

  const transitionNote =
    instant?.transition === "gap"
      ? t("time.gap", { offset: offsetLabel(instant.offset) })
      : instant?.transition === "fold"
        ? t("time.fold", { offset: offsetLabel(instant.offset) })
        : null;

  const fileName = preset
    ? `zenit-dome-${sky === "north" ? "northern" : "southern"}-sky.stl`
    : `zenit-dome-${dateText}.stl`;

  const canBuild = shown !== null && font !== null && checked !== null && checked.problem === null;
  const request = canBuild
    ? () => ({
        holes: shown.holes.map((h: Hole) => ({ x: h.x, y: h.y, z: h.z, dist: h.dist, diam: h.diam })),
        text: checked.text,
        font: font.file,
      })
    : null;

  /** Why there is no sky to draw yet, the first reason that applies; null when there is one. */
  const waiting = ((): Waiting | null => {
    if (failedInput !== null && failedInput === skyInput) return "failed";
    if (!preset) {
      if (place === null) return "noPlace";
      if (place.looking) return "looking";
      if (place.zone === null) return "noZone";
      if (date === null || time === null) return "badDate";
    }
    return drawn === null ? "drawing" : null;
  })();
  const placeholder = waiting === null ? null : t(PLACEHOLDERS[waiting]);
  // Why "Download the STL" cannot be pressed, said under it
  const downloadReason = canBuild
    ? null
    : waiting !== null
      ? t(`download.why.${waiting}`)
      : fontFailed
        ? t("download.why.fontFailed")
        : font === null
          ? t("download.why.font")
          : checked?.problem
            ? t("download.why.text")
            : t("download.why.drawing");

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-4 px-4 pt-3 pb-8">
      <header className="flex items-center justify-between gap-2">
        <p className="flex min-h-11 shrink-0 items-center gap-2 text-xl font-semibold">
          <Sparkles aria-hidden className="size-6 text-primary" />
          Zenit
          <span className="font-normal text-muted-foreground">{t("title")}</span>
        </p>
        <DomeMenu />
      </header>
      <main className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">{t("heading")}</h1>
        <p className="text-base">{t("intro")}</p>
        <Button asChild variant="outline" className="self-start">
          <a {...MODEL_LINK}>
            {t("model.button")}
            <ExternalLink aria-hidden className="size-5" />
          </a>
        </Button>
        {/* One column on a phone, in the order of the work (the sky, the place, the time, the preview, the text, the
            planets, the advanced settings, the download); two on a wide screen, with the preview and the download
            sticky on the right. Each column is "contents" on a phone, so its cards take their place by order. */}
        <div className="flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start">
          <div className="contents md:flex md:min-w-0 md:flex-col md:gap-4">
            <Card className="order-1">
              <ChoiceGroup
                legend={t("sky.legend")}
                groupName="sky"
                layout="grid-cols-1"
                value={sky}
                onChange={(v) => {
                  setSky(v as Sky);
                }}
                options={[
                  { value: "date", label: t("sky.date") },
                  { value: "north", label: t("sky.north") },
                  { value: "south", label: t("sky.south") },
                ]}
              />
            </Card>
            {!preset && (
              <Card aria-labelledby="place-title" className="order-2">
                <CardTitle id="place-title">{t("place.title")}</CardTitle>
                <PlaceField place={place} offset={instant?.offset ?? null} onPlace={setPlace} />
              </Card>
            )}
            {!preset && (
              <Card aria-labelledby="when-title" className="order-3">
                <CardTitle id="when-title">{t("time.title")}</CardTitle>
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor={dateId} className="mb-1 block text-base font-medium">
                      {t("time.date")}
                    </label>
                    <input
                      id={dateId}
                      type="date"
                      min={isoDate(FIRST_DATE)}
                      max={isoDate(LAST_DATE)}
                      value={dateText}
                      onChange={(event) => setDateText(event.target.value)}
                      className={field}
                      data-testid="date"
                    />
                  </div>
                  <div>
                    <label htmlFor={timeId} className="mb-1 block text-base font-medium">
                      {t("time.time")}
                    </label>
                    <input
                      id={timeId}
                      ref={timeRef}
                      type="time"
                      value={timeText}
                      onChange={(event) => setTimeText(event.target.value)}
                      aria-describedby={`${timeId}-zone`}
                      className={field}
                      data-testid="time"
                    />
                    <p id={`${timeId}-zone`} className="mt-1 text-sm text-muted-foreground" data-testid="time-zone">
                      {place?.zone ? t("time.zoneHint", { zone: place.zone }) : t("time.zoneHintNone")}
                    </p>
                  </div>
                </div>
                {date === null && (
                  <p role="alert" className="mt-2 text-sm text-danger">
                    {t("time.range")}
                  </p>
                )}
                {transitionNote && <p className="mt-2 text-sm">{transitionNote}</p>}
              </Card>
            )}
            <Card aria-labelledby="text-title" className="order-5">
              <CardTitle id="text-title">{t("text.title")}</CardTitle>
              <TextField
                value={text}
                onChange={setOwnText}
                width={width}
                problem={checked?.problem ?? null}
                formats={preset ? null : formats}
                format={format}
                onFormat={(f) => {
                  setFormat(f);
                }}
                edited={ownText !== null}
                onUseDate={() => setOwnText(null)}
                fontFailed={fontFailed}
                onRetryFont={loadTheFont}
                preset={preset}
              />
            </Card>
            {!preset && (
              <Card aria-labelledby="bodies-title" className="order-6">
                <CardTitle id="bodies-title">{t("bodies.title")}</CardTitle>
                <SwitchField label={t("bodies.planets")} checked={planets} onChange={setPlanets} />
                <SwitchField label={t("bodies.moon")} checked={moon} onChange={setMoon} />
                {moonWarning && (
                  <p role="alert" className="mt-1 text-sm font-medium" data-testid="moon-warning">
                    {moonWarning}
                  </p>
                )}
              </Card>
            )}
            {!preset && (
              <Card className="order-7">
                <Fold summary={t("advanced.title")} summaryClassName="text-lg font-semibold" testId="advanced">
                  <div className="mt-2 flex flex-col gap-3">
                    <div>
                      <p className="text-base font-medium">{t("advanced.faintest")}</p>
                      <p className="text-sm text-muted-foreground">
                        {t("advanced.faintestHint", {
                          value: formatNumber(magLimit, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
                        })}
                      </p>
                      <Slider
                        label={t("advanced.faintest")}
                        valueText={formatNumber(magLimit, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        min={FAINTEST.min}
                        max={FAINTEST.max}
                        step={FAINTEST.step}
                        value={[magLimit]}
                        onValueChange={([v]) => v !== undefined && setMagTouched(Math.round(v * 10) / 10)}
                      />
                    </div>
                    <SwitchField label={t("advanced.highlight")} checked={highlight} onChange={setHighlight} />
                  </div>
                </Fold>
              </Card>
            )}
          </div>
          <div className="contents md:sticky md:top-3 md:flex md:min-w-0 md:flex-col md:gap-4">
            <Card aria-labelledby="preview-title" className="order-4">
              <CardTitle id="preview-title">{t("preview.title")}</CardTitle>
              <Preview
                sky={placeholder === null ? drawn : null}
                preset={preset}
                moonWarning={moonWarning}
                placeholder={placeholder}
              />
            </Card>
            <Card aria-labelledby="download-title" className="order-8">
              <CardTitle id="download-title">{t("download.title")}</CardTitle>
              <DownloadPanel
                request={request}
                reason={downloadReason}
                fileName={fileName}
                moonWarning={moonWarning}
                onChangeTime={() => timeRef.current?.focus()}
              />
            </Card>
          </div>
        </div>
        <PrivacyNote id="privacy" />
        <Sources id="sources" />
      </main>
      <footer className="mt-auto flex flex-wrap justify-center gap-x-2 pt-4 text-sm">
        {(
          [
            ["privacy", "footer.privacy"],
            ["sources", "footer.sources"],
          ] as const
        ).map(([target, key]) => (
          <button
            key={target}
            type="button"
            onClick={() => {
              const element = document.getElementById(target);
              // A section in a fold opens first
              element?.querySelectorAll("details").forEach((d) => (d.open = true));
              element?.scrollIntoView();
              element?.focus();
            }}
            className="inline-flex min-h-11 items-center px-3 text-muted-foreground underline hover:text-foreground"
          >
            {t(key)}
          </button>
        ))}
        <a
          href="./THIRD_PARTY_NOTICES.txt"
          className="inline-flex min-h-11 items-center px-3 text-muted-foreground underline hover:text-foreground"
        >
          {t("footer.notices")}
        </a>
        <a
          href={__REPOSITORY_URL__}
          rel="noreferrer noopener"
          className="inline-flex min-h-11 items-center px-3 text-muted-foreground underline hover:text-foreground"
        >
          {t("footer.source")}
        </a>
      </footer>
    </div>
  );
}
