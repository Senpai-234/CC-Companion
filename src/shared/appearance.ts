/**
 * Colour and icon a task can carry (like Claude projects). Stored as keys, not
 * hex values, so a later dark theme can map them to different shades.
 */
export const TASK_COLORS = {
  gray: '#6B6B73',
  blue: '#4F6BED',
  violet: '#8B5CF6',
  pink: '#DB2777',
  red: '#DC2626',
  orange: '#EA580C',
  amber: '#D99A1E',
  green: '#3A9D5D',
  teal: '#0D9488',
  cyan: '#0891B2'
} as const

export type TaskColor = keyof typeof TASK_COLORS
export const TASK_COLOR_KEYS = Object.keys(TASK_COLORS) as TaskColor[]

/** Icon keys; the renderer maps them to lucide-react components. */
export const TASK_ICON_KEYS = [
  'lightbulb',
  'sparkles',
  'star',
  'heart',
  'flag',
  'bookmark',
  'bug',
  'wrench',
  'hammer',
  'code',
  'terminal',
  'database',
  'palette',
  'layout',
  'image',
  'file-text',
  'message',
  'bell',
  'shield',
  'lock',
  'zap',
  'rocket',
  'target',
  'globe',
  'gauge',
  'test-tube',
  'package',
  'puzzle'
] as const

export type TaskIcon = (typeof TASK_ICON_KEYS)[number]

export const TASK_COLOR_LABELS: Record<TaskColor, string> = {
  gray: 'Grau',
  blue: 'Blau',
  violet: 'Violett',
  pink: 'Pink',
  red: 'Rot',
  orange: 'Orange',
  amber: 'Gelb',
  green: 'Grün',
  teal: 'Petrol',
  cyan: 'Cyan'
}

export const TASK_ICON_LABELS: Record<TaskIcon, string> = {
  lightbulb: 'Glühbirne',
  sparkles: 'Funken',
  star: 'Stern',
  heart: 'Herz',
  flag: 'Flagge',
  bookmark: 'Lesezeichen',
  bug: 'Bug',
  wrench: 'Schraubenschlüssel',
  hammer: 'Hammer',
  code: 'Code',
  terminal: 'Terminal',
  database: 'Datenbank',
  palette: 'Palette',
  layout: 'Layout',
  image: 'Bild',
  'file-text': 'Dokument',
  message: 'Nachricht',
  bell: 'Glocke',
  shield: 'Schild',
  lock: 'Schloss',
  zap: 'Blitz',
  rocket: 'Rakete',
  target: 'Ziel',
  globe: 'Globus',
  gauge: 'Tacho',
  'test-tube': 'Test',
  package: 'Paket',
  puzzle: 'Puzzle'
}
