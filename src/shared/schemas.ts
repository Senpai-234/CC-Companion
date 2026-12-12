import { z } from 'zod'
import { TASK_COLOR_KEYS, TASK_ICON_KEYS } from './appearance'

export const createProjectInputSchema = z.object({
  name: z.string().trim().min(1, 'Name darf nicht leer sein').max(200),
  path: z.string().trim().min(1).nullable().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional()
})
export type CreateProjectInput = z.input<typeof createProjectInputSchema>

export const taskPrioritySchema = z.enum(['low', 'medium', 'high'])
export const taskStatusSchema = z.enum(['open', 'in_progress', 'done'])

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, 'Titel darf nicht leer sein').max(500),
  projectId: z.string().min(1).nullable(),
  idea: z
    .string()
    .max(100_000)
    .nullable()
    .transform((v) => (v && v.trim() ? v : null)),
  priority: taskPrioritySchema,
  status: taskStatusSchema,
  color: z.enum(TASK_COLOR_KEYS).nullable().optional(),
  icon: z.enum(TASK_ICON_KEYS).nullable().optional(),
  /** Tag names; unknown names are created. */
  tags: z
    .array(z.string().trim().min(1).max(50))
    .max(30)
    .transform((names) => dedupeCaseInsensitive(names))
})
export type TaskInput = z.input<typeof taskInputSchema>

export const taskPatchSchema = taskInputSchema.partial()
export type TaskPatch = z.input<typeof taskPatchSchema>

function dedupeCaseInsensitive(names: string[]): string[] {
  const seen = new Set<string>()
  return names.filter((n) => {
    const key = n.toLocaleLowerCase('de')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
