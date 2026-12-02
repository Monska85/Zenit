// SPDX-License-Identifier: GPL-3.0-or-later

import { Languages, Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LANGUAGES, languageName } from "../../i18n/core";
import { chooseLanguage, currentLanguage } from "../../lib/language";
import { chooseTheme, currentTheme } from "../../lib/theme";
import type { ThemeChoice } from "../../lib/storage";

const THEMES = [
  { choice: "system", label: "theme.system", Icon: Monitor },
  { choice: "light", label: "theme.light", Icon: Sun },
  { choice: "dark", label: "theme.dark", Icon: Moon },
] as const satisfies ReadonlyArray<{ choice: ThemeChoice; label: string; Icon: typeof Sun }>;

/** The theme and language choices, shared by the web app's menu and the star dome generator's. */
export function Preferences() {
  const { t } = useTranslation();
  const [theme, setTheme] = useState<ThemeChoice>(currentTheme);
  const [language, setLanguage] = useState<string | null>(currentLanguage);
  return (
    <>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-muted-foreground">{t("theme.legend")}</legend>
        {THEMES.map(({ choice, label, Icon }) => (
          <label
            key={choice}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted"
          >
            <input
              type="radio"
              name="theme"
              value={choice}
              checked={theme === choice}
              onChange={() => {
                chooseTheme(choice);
                setTheme(choice);
              }}
              className="size-4 accent-[var(--primary)]"
            />
            <Icon aria-hidden className="size-5" />
            {t(label)}
          </label>
        ))}
      </fieldset>
      <fieldset className="mt-3">
        <legend className="mb-1 text-sm font-medium text-muted-foreground">{t("language.legend")}</legend>
        {[null, ...LANGUAGES].map((choice) => (
          <label
            key={choice ?? "system"}
            // Each language is named in its own language, and read out in it
            lang={choice ?? undefined}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted"
          >
            <input
              type="radio"
              name="language"
              value={choice ?? "system"}
              checked={language === choice}
              onChange={() => {
                setLanguage(choice);
                void chooseLanguage(choice);
              }}
              className="size-4 accent-[var(--primary)]"
            />
            {choice === null ? (
              <Monitor aria-hidden className="size-5" />
            ) : (
              <Languages aria-hidden className="size-5" />
            )}
            {choice === null ? t("language.system") : languageName(choice)}
          </label>
        ))}
      </fieldset>
    </>
  );
}
