// SPDX-License-Identifier: GPL-3.0-or-later

// The text of a page (docs/adr/0007-translations.md), shared by the web app and the star dome generator. Each page
// starts the one instance with its own catalogs (`startI18n`): English bundled with the page, and a loader per file of
// the other languages, each loaded only when its language is chosen. Nothing is ever fetched from another site.
//
// Components translate with `useTranslation`, which renders them again when the language changes; plain modules call
// `i18n.t` when they make a sentence.

import i18next, { type ParseKeys, type TypeOptions } from "i18next";
import { initReactI18next } from "react-i18next";

export const SOURCE_LANGUAGE = "en";

export const i18n = i18next.createInstance();

type Loader = () => Promise<{ default: Record<string, unknown> }>;

const folder = (path: string): string => /\/locales\/([^/]+)\//.exec(path)?.[1] ?? "";

/** The languages the page has a catalog for, English first; filled by `startI18n`. */
export const LANGUAGES: string[] = [SOURCE_LANGUAGE];

let loaders: Record<string, Loader> = {};

/** Starts the instance with the page's English catalogs and the loaders of the other languages' files. */
export function startI18n(english: Record<string, Record<string, unknown>>, files: Record<string, Loader>): void {
  loaders = files;
  LANGUAGES.splice(
    1,
    LANGUAGES.length,
    ...new Set(
      Object.keys(files)
        .map(folder)
        .filter((language) => language !== SOURCE_LANGUAGE)
        .sort(),
    ),
  );
  void i18n.use(initReactI18next).init({
    lng: SOURCE_LANGUAGE,
    fallbackLng: SOURCE_LANGUAGE,
    ns: Object.keys(english),
    defaultNS: "common",
    resources: { [SOURCE_LANGUAGE]: english },
    // English is here already, so the instance is ready when this has run: no first render without text
    initAsync: false,
    // Every translated string is rendered as React text, which React escapes; escaping here too would show "&amp;"
    // A value is never read as a key or a nesting (a favorite named "$t(...)" or "{{x}}" stays as typed)
    interpolation: { escapeValue: false, skipOnVariables: true },
    returnNull: false,
    react: { useSuspense: false },
  });
}

const primary = (tag: string): string => tag.trim().toLowerCase().split("-")[0] ?? "";

/**
 * The language to show: the saved choice when the app has it, else the first of the browser's languages whose primary
 * subtag has a catalog ("it-CH" gives "it"), else English.
 */
export function resolveLanguage(
  saved: string | null,
  browser: readonly string[],
  available: readonly string[] = LANGUAGES,
): string {
  if (saved !== null && available.includes(saved)) return saved;
  for (const tag of browser) {
    const language = primary(tag);
    if (available.includes(language)) return language;
  }
  return SOURCE_LANGUAGE;
}

/** Loads the catalogs of `language` when they are not here yet, then switches to it. */
export async function changeLanguage(language: string): Promise<void> {
  if (!LANGUAGES.includes(language)) language = SOURCE_LANGUAGE;
  if (!i18n.hasResourceBundle(language, "common")) {
    const files = Object.entries(loaders).filter(([path]) => folder(path) === language);
    const loaded = await Promise.all(files.map(async ([path, load]) => [path, (await load()).default] as const));
    for (const [path, data] of loaded) {
      const namespace = /\/([^/]+)\.json$/.exec(path)?.[1] ?? "";
      i18n.addResourceBundle(language, namespace, data);
    }
  }
  await i18n.changeLanguage(language);
}

/** The namespaces the catalogs' types declare (./i18next.d.ts). */
type Namespace = keyof TypeOptions["resources"] & string;

/** A key of any namespace, written "namespace:key". */
export type MessageKey = { [N in Namespace]: `${N}:${ParseKeys<N>}` }[Namespace];

/** A sentence kept for later: translated when it is shown, in the language of that moment. */
export interface Message {
  key: MessageKey;
  values?: Record<string, string | number>;
}

export const message = (key: MessageKey, values?: Record<string, string | number>): Message =>
  values === undefined ? { key } : { key, values };

/** The text of a message in the active language. */
export const translate = (text: Message): string =>
  // The key was checked where the message was made; `t` takes one namespace's keys at a time
  i18n.t(text.key as ParseKeys, text.values ?? {});

/**
 * The locale for dates: the browser's own tag when it is a variant of the active language (en-GB keeps its day-first
 * dates in English), else the active language.
 */
export function dateLocale(browser: readonly string[]): string {
  return browser.find((tag) => primary(tag) === i18n.language) ?? i18n.language;
}

/** A language's name in that language ("English", "Italiano"), for the language choice. */
export function languageName(language: string): string {
  try {
    const name = new Intl.DisplayNames([language], { type: "language" }).of(language);
    if (name && name !== language) return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  } catch {
    // An old browser without Intl.DisplayNames
  }
  return language;
}

/** A list in the active language's words: "Red, Green, and Blue" in English, "Rosso, Verde e Blu" in Italian. */
export const formatList = (items: readonly string[]): string =>
  new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(items);

/** A number in the active language's digits and separators. */
export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
  new Intl.NumberFormat(i18n.language, options).format(value);
