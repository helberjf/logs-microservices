import { z } from "zod";

export const logLevelEnum = z.enum([
  "trace",
  "debug",
  "info",
  "warn",
  "error",
  "fatal",
]);

export const ingestLogSchema = z.object({
  ts: z.string().datetime({ offset: true }),
  service: z.string().min(1).max(120),
  env: z.string().min(1).max(40).optional(),
  level: logLevelEnum,
  message: z.string().min(1).max(20000),
  traceId: z.string().max(128).optional(),
  spanId: z.string().max(128).optional(),
  dedupeKey: z.string().min(1).max(180).optional(),
  attrs: z.record(z.string(), z.unknown()).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  raw: z.unknown().optional(),
});

export const ingestBodySchema = z.union([
  ingestLogSchema,
  z.array(ingestLogSchema).min(1).max(500),
]);

export const searchQuerySchema = z
  .object({
    service: z.string().min(1).max(120).optional(),
    env: z.string().min(1).max(40).optional(),
    level: logLevelEnum.optional(),
    traceId: z.string().min(1).max(128).optional(),
    spanId: z.string().min(1).max(128).optional(),
    attrKey: z.string().min(1).max(120).optional(),
    attrValue: z.string().min(1).max(500).optional(),
    q: z.string().min(1).max(200).optional(),
    from: z.string().datetime({ offset: true }).optional(),
    to: z.string().datetime({ offset: true }).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursorTs: z.string().datetime({ offset: true }).optional(),
    cursorId: z.coerce.number().int().positive().optional(),
  })
  .refine((q) => Boolean(q.cursorTs) === Boolean(q.cursorId), {
    message: "cursorTs and cursorId must be provided together",
    path: ["cursor"],
  })
  .refine((q) => !q.attrValue || Boolean(q.attrKey), {
    message: "attrKey must be provided when attrValue is used",
    path: ["attrKey"],
  });

export const statsQuerySchema = z.object({
  service: z.string().min(1).max(120).optional(),
  env: z.string().min(1).max(40).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  bucketMinutes: z.coerce.number().int().min(1).max(1440).default(60),
});

export type IngestLog = z.infer<typeof ingestLogSchema>;
export type SearchQuery = z.infer<typeof searchQuerySchema>;
export type StatsQuery = z.infer<typeof statsQuerySchema>;

/** The job payload the API enqueues and the worker validates again. */
export type IngestPayload = Omit<IngestLog, "env" | "attrs" | "context"> & {
  env: string;
  attrs: Record<string, unknown>;
  context: Record<string, unknown>;
  raw: unknown;
};
