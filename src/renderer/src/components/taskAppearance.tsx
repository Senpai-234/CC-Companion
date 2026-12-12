import {
  Bell,
  Bookmark,
  Bug,
  Code,
  Database,
  FileText,
  Flag,
  Gauge,
  Globe,
  Hammer,
  Heart,
  Image,
  LayoutDashboard,
  Lightbulb,
  Lock,
  MessageSquare,
  Package,
  Palette,
  Puzzle,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Target,
  Terminal,
  TestTube,
  Wrench,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { TASK_COLORS, type TaskColor, type TaskIcon } from '@shared/appearance'

export const TASK_ICONS: Record<TaskIcon, LucideIcon> = {
  lightbulb: Lightbulb,
  sparkles: Sparkles,
  star: Star,
  heart: Heart,
  flag: Flag,
  bookmark: Bookmark,
  bug: Bug,
  wrench: Wrench,
  hammer: Hammer,
  code: Code,
  terminal: Terminal,
  database: Database,
  palette: Palette,
  layout: LayoutDashboard,
  image: Image,
  'file-text': FileText,
  message: MessageSquare,
  bell: Bell,
  shield: Shield,
  lock: Lock,
  zap: Zap,
  rocket: Rocket,
  target: Target,
  globe: Globe,
  gauge: Gauge,
  'test-tube': TestTube,
  package: Package,
  puzzle: Puzzle
}

interface TileProps {
  color: TaskColor | null
  icon: TaskIcon | null
  size?: 'sm' | 'md'
  /** Show a placeholder even when neither colour nor icon is set. */
  placeholder?: boolean
}

/** Small rounded tile with the task's icon tinted in its colour. */
export function TaskTile({ color, icon, size = 'sm', placeholder = false }: TileProps) {
  if (!color && !icon && !placeholder) return null
  const hex = color ? TASK_COLORS[color] : '#6B6B73'
  const Icon = icon ? TASK_ICONS[icon] : null
  const box = size === 'md' ? 'size-10 rounded-card' : 'size-6 rounded-[6px]'
  const glyph = size === 'md' ? 'size-5' : 'size-3.5'
  return (
    <span
      className={`flex shrink-0 items-center justify-center ${box}`}
      style={{ backgroundColor: `${hex}1F`, color: hex }}
      aria-hidden
    >
      {Icon ? <Icon className={glyph} /> : <span className="size-2 rounded-full" style={{ backgroundColor: hex }} />}
    </span>
  )
}
