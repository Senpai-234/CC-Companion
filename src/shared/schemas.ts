import { z } from 'zod'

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
