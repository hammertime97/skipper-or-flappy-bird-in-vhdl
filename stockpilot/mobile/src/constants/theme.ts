/**
 * StockPilot's look: a cockpit at dusk. Deep ink for the sky and the main buttons, one clear blue for
 * links and charts, and a warm "beacon" for the plane and small highlights. Red, amber and green are
 * kept for stock status and always come with a label.
 */

export const Colors = {
  light: {
    text: '#0e1a2e',
    textSecondary: '#44526a',
    textMuted: '#5f6d85',
    background: '#eef2f8',
    surface: '#ffffff',
    surfaceAlt: '#e3e9f3',
    border: '#d8e0ec',
    grid: '#e4e9f2',
    tint: '#1f55d0',
    tintText: '#ffffff',
    tintSoft: '#e4ecfc',
    action: '#14274a',
    actionText: '#ffffff',
    series: '#2a62d9',
    seriesSoft: '#b5cbf6',
    positive: '#08713c',
    negative: '#b3243a',
    good: '#0e9f5a',
    warning: '#f2a71b',
    serious: '#e8763a',
    critical: '#cf3341',
  },
  dark: {
    text: '#edf2fb',
    textSecondary: '#bac6db',
    textMuted: '#93a1ba',
    background: '#0a1120',
    surface: '#131d31',
    surfaceAlt: '#1d2942',
    border: '#27344f',
    grid: '#22304a',
    tint: '#86adff',
    tintText: '#0a1120',
    tintSoft: '#1c2d50',
    action: '#e9effa',
    actionText: '#0c1b33',
    series: '#5b8df5',
    seriesSoft: '#2b4884',
    positive: '#5fd39a',
    negative: '#ff8d97',
    good: '#2fbf7a',
    warning: '#f5b53c',
    serious: '#f08a52',
    critical: '#f0626d',
  },
} as const;

export type Palette = { [K in keyof typeof Colors.light]: string };

/** The sky is the same in light and dark mode. */
export const SkyColors = {
  ink: '#0c1b33',
  beacon: '#ff9a5c',
  soft: 'rgba(255,255,255,0.82)',
  line: 'rgba(255,255,255,0.16)',
} as const;

/** Headings and big numbers: B612, drawn for aircraft cockpit screens. One weight, so never add fontWeight to it. */
export const DISPLAY = 'B612-Bold';

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = { sm: 10, md: 16, lg: 22, pill: 999 } as const;
