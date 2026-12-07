import { DateTime } from 'luxon';
import { z } from 'zod';
export const choiceSchema = z.enum(['girl', 'boy']);
export const voteSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/), choice: choiceSchema,
  anonymous: z.boolean(), name: z.string().trim().max(100).optional(),
  comment: z.string().trim().max(1000).optional()
}).superRefine((v, ctx) => {
  if (!v.anonymous && !v.name)
    ctx.addIssue({ code: 'custom', message: 'Ingresá tu nombre o alias.', path: ['name'] });
});
export function parseSchedule(input: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) throw new Error('Fecha inválida.');
  const date = DateTime.fromISO(input, { zone: 'America/Argentina/Buenos_Aires' });
  if (!date.isValid) throw new Error('Fecha inválida.');
  return date.toUTC().toISO()!;
}
export function publicEvent(event: any, voteCounts: { girl: number; boy: number }, now: Date) {
  const state = event.published_at ? 'revealed' : !event.scheduled_at ? 'unscheduled' : new Date(event.scheduled_at) <= now ? 'waiting' : 'scheduled';
  return { state, scheduledAt: event.scheduled_at, publishedAt: event.published_at,
    total: voteCounts.girl + voteCounts.boy, voteCounts, serverNow: now.toISOString(), ...(state === 'revealed' ? { result: event.result } : {}) };
}
