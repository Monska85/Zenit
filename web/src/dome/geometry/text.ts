// SPDX-License-Identifier: GPL-3.0-or-later

// The engraved text's outline (docs/web/dome-generator-v1.md#engraved-text): Liberation Sans Regular, capitals 4.5 mm
// high on the baseline z = 9, centered on y = 0 by its advance width, read toward +y from outside (+x), no kerning.
// Outlines are flattened to a chord error of at most `sag` mm.

import type { Point } from "./profile";

/** The few font operations the outline needs (opentype.js's Font has them). */
export interface OutlineFont {
  unitsPerEm: number;
  tables: { os2: { sCapHeight: number } };
  charToGlyphIndex(ch: string): number;
  getAdvanceWidth(text: string, fontSize: number, options?: { kerning?: boolean }): number;
  getPath(
    text: string,
    x: number,
    y: number,
    fontSize: number,
    options?: { kerning?: boolean },
  ): { commands: PathCommand[] };
}

type PathCommand =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Z" };

export const TEXT_HEIGHT = 4.5;
export const TEXT_BASELINE_Z = 9.0;
export const TEXT_LINE_WIDTH = 52.0;
export const TEXT_MAX_CHARACTERS = 40;

/** The em size in millimeters that gives capitals TEXT_HEIGHT high. */
export const emSize = (font: OutlineFont): number => (TEXT_HEIGHT * font.unitsPerEm) / font.tables.os2.sCapHeight;

/** Width of the text along the line, millimeters. */
export const textWidth = (font: OutlineFont, text: string): number =>
  font.getAdvanceWidth(text, emSize(font), { kerning: false });

export type TextProblem =
  { kind: "too-many-characters" } | { kind: "missing-glyph"; character: string } | { kind: "too-wide"; width: number };

/** Control characters and line or paragraph separators are refused. */
function isControl(ch: string): boolean {
  const c = ch.codePointAt(0) ?? 0;
  return c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
}

/** The text as it is engraved (spaces at both ends removed), or the first rule it breaks. */
export function checkText(font: OutlineFont, raw: string): { text: string; problem: TextProblem | null } {
  const text = raw.trim();
  const characters = [...text];
  if (characters.length > TEXT_MAX_CHARACTERS) return { text, problem: { kind: "too-many-characters" } };
  for (const ch of characters) {
    if (isControl(ch) || (ch !== " " && font.charToGlyphIndex(ch) <= 0)) {
      return { text, problem: { kind: "missing-glyph", character: ch } };
    }
  }
  const width = textWidth(font, text);
  if (width > TEXT_LINE_WIDTH) return { text, problem: { kind: "too-wide", width } };
  return { text, problem: null };
}

function flattenQuadratic(p0: Point, p1: Point, p2: Point, sag: number, out: Point[]): void {
  const d = Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]);
  const n = Math.max(1, Math.ceil(Math.sqrt(d / (4 * sag))));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]);
  }
}

function flattenCubic(p0: Point, p1: Point, p2: Point, p3: Point, sag: number, out: Point[]): void {
  const d = Math.max(
    Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]),
    Math.hypot(p1[0] - 2 * p2[0] + p3[0], p1[1] - 2 * p2[1] + p3[1]),
  );
  const n = Math.max(1, Math.ceil(Math.sqrt((6 * d) / (8 * sag))));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const e = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]]);
  }
}

/** The contours of the text in the plane of the line: first coordinate along y, second along z (millimeters), filled
 * with the non-zero rule. Empty for an empty text. */
export function textContours(font: OutlineFont, text: string, sag: number): Point[][] {
  if (text === "") return [];
  const size = emSize(font);
  const x0 = -textWidth(font, text) / 2;
  // opentype.js draws with y down from the baseline: z = baseline - y.
  const map = (x: number, y: number): Point => [x, TEXT_BASELINE_Z - y];
  const contours: Point[][] = [];
  let current: Point[] = [];
  const close = () => {
    if (current.length > 2) {
      const first = current[0] as Point;
      const last = current[current.length - 1] as Point;
      if (first[0] === last[0] && first[1] === last[1]) current.pop();
      contours.push(current);
    }
    current = [];
  };
  for (const c of font.getPath(text, x0, 0, size, { kerning: false }).commands) {
    if (c.type === "M") {
      close();
      current = [map(c.x, c.y)];
    } else if (c.type === "L") {
      current.push(map(c.x, c.y));
    } else if (c.type === "Q") {
      flattenQuadratic(current[current.length - 1] as Point, map(c.x1, c.y1), map(c.x, c.y), sag, current);
    } else if (c.type === "C") {
      flattenCubic(current[current.length - 1] as Point, map(c.x1, c.y1), map(c.x2, c.y2), map(c.x, c.y), sag, current);
    } else {
      close();
    }
  }
  close();
  return contours;
}
