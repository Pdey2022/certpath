import { z } from "zod";
const int = z.number().int().nonnegative();
const percent = int.min(1).max(100);
export const engineSettings = z
  .object({
    revision: int,
    enabled: z.boolean(),
    adaptive: z.boolean(),
    weighted: z.boolean(),
    review: z.boolean(),
    backtrack: z.boolean(),
    count: int.min(1).max(250),
    minutes: int.min(1).max(360),
    benchmark: percent,
    readiness: percent,
    attempts: int.min(1).max(10),
  })
  .strict();
export type Settings = z.infer<typeof engineSettings>;
const mode = z.enum(["fixed", "adaptive"]);
const base = z.object({
  certificationId: z.string().regex(/^[a-zA-Z0-9:_-]{1,128}$/),
  examVersionId: z.string().regex(/^[a-zA-Z0-9:_-]{1,128}$/),
  mode,
});
const id = z.string().uuid();
const run = base.extend({ runId: id });
const position = int.max(249);
export const engineCommand = z.discriminatedUnion("action", [
  base.extend({ action: z.literal("list") }).strict(),
  run.extend({ action: z.literal("start") }).strict(),
  run
    .extend({ action: z.literal("view"), position: position.optional() })
    .strict(),
  run
    .extend({
      action: z.literal("answer"),
      stamp: int,
      position,
      key: z.string().min(1).max(128),
    })
    .strict(),
  run.extend({ action: z.literal("finish"), stamp: int }).strict(),
]);
const item = z.object({
  stem: z.string(),
  chosen: z.string().nullable(),
  options: z.array(
    z
      .object({
        key: z.string(),
        text: z.string(),
        explanation: z.string().nullable().optional(),
        correct: z.boolean().optional(),
      })
      .strict(),
  ),
});
const status = z.object({
  id,
  settings: engineSettings,
  stamp: int,
  answered: int,
  position,
});
export const engineResponse = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("list"),
    settings: engineSettings.nullable(),
    runs: z.array(
      z.object({
        id,
        started: int,
        score: int.nullable(),
        expired: z.boolean(),
      }),
    ),
  }),
  status.extend({
    state: z.literal("active"),
    remaining: int,
    item,
    marked: z.array(position),
  }),
  status.extend({
    state: z.literal("complete"),
    score: int,
    expired: z.boolean(),
    streak: int,
    item: item.nullable(),
  }),
]);
export type EngineCommand = z.infer<typeof engineCommand>;
export type EngineResponse = z.infer<typeof engineResponse>;
// Largest remainder keeps the sum equal to the target even with fractional quotas.
export function allocateQuestions(points: number[], target: number) {
  const counts = points.map((p) => Math.floor((p * target) / 10000));
  const remaining = target - counts.reduce((a, b) => a + b, 0);
  const order = points
    .map((p, i) => ({ i, remainder: (p * target) % 10000 }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, remaining)) counts[i] = counts[i]! + 1;
  return counts;
}
export type Weight = { domainId: string; points: number };
export function quotas(weights: Weight[], count: number) {
  const counts = allocateQuestions(
    weights.map((w) => w.points),
    count,
  );
  return weights.map((w, i) => ({ domain: w.domainId, needed: counts[i]! }));
}
