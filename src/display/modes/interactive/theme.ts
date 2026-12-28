import { TextAttributes } from '@opentui/core';

export const { BOLD } = TextAttributes;

interface Ink {
  fg?: string;
  attributes?: number;
}

export function ink(fg: string | undefined, attributes = 0): Ink {
  const style: Ink = {};
  if (fg) style.fg = fg;
  if (attributes) style.attributes = attributes;
  return style;
}
export const borderInk = (color: string | undefined): { borderColor?: string } =>
  color ? { borderColor: color } : {};
export const fillInk = (color: string | undefined): { backgroundColor?: string } =>
  color ? { backgroundColor: color } : {};

export type Tone = 'accent' | 'pass' | 'fail' | 'error' | 'muted';

/** `unknown` means the terminal did not report its background; nothing may assume one. */
export type ThemeMode = 'dark' | 'light' | 'unknown';

/** Body text keeps the terminal's own foreground; the palette only marks owned chrome and states.
 * Fills always come with their own foreground (selectedBg/selectedFg, alertBg/alertFg). */
export interface Palette {
  accent?: string;
  pass?: string;
  fail?: string;
  error?: string;
  muted?: string;
  rule?: string;
  quote?: string;
  selectedBg?: string;
  selectedFg?: string;
  alertBg?: string;
  alertFg?: string;
}

// Status and accent colors keep at least 4.5:1 against the selected-row fill of their own theme.
const DARK: Required<Palette> = {
  accent: '#82aaff',
  pass: '#5fd38d',
  fail: '#ff7b7b',
  error: '#e8b04b',
  muted: '#9aa2b4',
  rule: '#3d4556',
  quote: '#56607a',
  selectedBg: '#25324a',
  selectedFg: '#f2f5fa',
  alertBg: '#5b2128',
  alertFg: '#ffe3e3',
};
const LIGHT: Required<Palette> = {
  accent: '#1d5bbf',
  pass: '#116329',
  fail: '#a40e26',
  error: '#7d4e00',
  muted: '#5b6170',
  rule: '#c3c8d2',
  quote: '#9aa3b5',
  selectedBg: '#dbe6f7',
  selectedFg: '#0f1a2e',
  alertBg: '#fbe0e0',
  alertFg: '#5a0d12',
};
// Unreported background: mid-tones near relative luminance 0.18 reach 4.5:1 on both black and white,
// and no fills are used, so selection falls back to the marker and bold default-foreground text.
const UNKNOWN: Palette = {
  accent: '#286ef0',
  pass: '#00883c',
  fail: '#e61e1e',
  error: '#c85000',
  muted: '#767676',
  rule: '#767676',
  quote: '#767676',
  alertFg: '#e61e1e',
};

export function palette(color: boolean, mode: ThemeMode): Palette {
  if (!color) return {};
  return mode === 'light' ? LIGHT : mode === 'dark' ? DARK : UNKNOWN;
}

export function toneColor(colors: Palette, tone: Tone): string | undefined {
  return colors[tone];
}
