// SPDX-License-Identifier: GPL-3.0-or-later

import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/components/button";
import { SelectField } from "../../ui/components/select";
import { TEXT_LINE_WIDTH, TEXT_MAX_CHARACTERS, type TextProblem } from "../geometry/text";
import { menuFormat, menuFormats, type DateFormat } from "../page/date-format";
import { formatNumber } from "./i18n";

/** The text engraved on the band: the field, the date format menu, the width used and the rule it breaks. */
export function TextField({
  value,
  onChange,
  width,
  problem,
  formats,
  format,
  onFormat,
  edited,
  onUseDate,
  fontFailed,
  onRetryFont,
  preset,
}: {
  value: string;
  onChange: (text: string) => void;
  /** The text's width in mm, or null while the font loads. */
  width: number | null;
  problem: TextProblem | null;
  /** Each format's example for the chosen date, or null for a preset (no date). */
  formats: Record<DateFormat, string> | null;
  format: DateFormat;
  onFormat: (format: DateFormat) => void;
  edited: boolean;
  /** Brings back the default text: the date, or a preset's name. */
  onUseDate: () => void;
  /** The font could not be loaded. */
  fontFailed: boolean;
  onRetryFont: () => void;
  /** A preset: its default text is its name, not a date. */
  preset: boolean;
}) {
  const { t } = useTranslation("dome");
  const id = useId();
  const usageId = useId();
  const problemText =
    problem === null
      ? null
      : problem.kind === "too-many-characters"
        ? t("text.tooManyCharacters", { count: TEXT_MAX_CHARACTERS })
        : problem.kind === "missing-glyph"
          ? t("text.missingGlyph", { character: problem.character })
          : t("text.tooWide", { width: formatNumber(TEXT_LINE_WIDTH) });
  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={id} className="mb-1 block text-base font-medium">
          {t("text.label")}
        </label>
        <input
          id={id}
          type="text"
          value={value}
          autoComplete="off"
          aria-describedby={usageId}
          aria-invalid={problem !== null}
          onChange={(event) => onChange(event.target.value)}
          className="block min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base"
          data-testid="text"
        />
        <p id={usageId} className="mt-1 text-sm text-muted-foreground" data-testid="text-usage">
          {width === null
            ? ""
            : t("text.usage", {
                used: formatNumber(Math.ceil(width)),
                total: formatNumber(TEXT_LINE_WIDTH),
              })}
        </p>
        {fontFailed && (
          <div role="alert" className="mt-1 flex flex-col items-start gap-2 text-sm font-medium text-danger">
            <p data-testid="font-failed">{t("text.fontFailed")}</p>
            <Button variant="outline" onClick={onRetryFont}>
              {t("text.retry")}
            </Button>
          </div>
        )}
        {problemText && (
          <p role="alert" className="mt-1 text-sm font-medium text-danger" data-testid="text-problem">
            {problemText}
          </p>
        )}
      </div>
      {formats !== null && (
        <SelectField
          label={t("text.format")}
          value={menuFormat(formats, format)}
          options={menuFormats(formats).map((f) => ({ value: f, label: formats[f] }))}
          onChange={(v) => onFormat(v as DateFormat)}
        />
      )}
      {edited && (
        <div>
          <Button variant="outline" onClick={onUseDate}>
            {t(preset ? "text.useName" : "text.useDate")}
          </Button>
        </div>
      )}
    </div>
  );
}
