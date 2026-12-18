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

export const launchRequest = z
  .object({
    settings: engineSettings,
    blueprintRevision: int,
    accuracy: int.max(100),
  })
  .strict();
export type LaunchRequest = z.infer<typeof launchRequest>;
export const engineUpdate = engineSettings.extend({
  activation: z
    .object({ confirmed: z.literal(true), blueprintRevision: int })
    .strict()
    .optional(),
});
export const launchReport = z.object({
  runs: z.array(
    z.object({
      mode,
      score: int.max(100),
      correct: int,
      sequence: z.array(
        z.object({ domain: z.string(), difficulty: z.string() }),
      ),
      sample: z.object({
        stem: z.string(),
        options: z.array(
          z.object({
            key: z.string(),
            text: z.string(),
            correct: z.boolean(),
            explanation: z.string().nullable(),
          }),
        ),
      }),
    }),
  ),
});
export type LaunchReport = z.infer<typeof launchReport>;
export function launchChecks(
  settings: Settings,
  domains: {
    itemId: string;
    title: string;
    published: number;
    easy: number;
    medium: number;
    hard: number;
  }[],
  weights: Weight[],
) {
  const total = domains.reduce((n, d) => n + d.published, 0);
  const valid =
    !!domains.length &&
    weights.length === domains.length &&
    weights.reduce((n, w) => n + w.points, 0) === 10000 &&
    domains.every((d) =>
      weights.some((w) => w.domainId === d.itemId && w.points > 0),
    );
  const targets =
    settings.weighted && valid ? quotas(weights, settings.count) : [];
  const rows = domains.map((d) => ({
    ...d,
    needed: targets.find((t) => t.domain === d.itemId)?.needed,
  }));
  const blockers: string[] = [],
    warnings: string[] = [];
  if (!engineSettings.safeParse(settings).success)
    blockers.push("Check question count, duration and thresholds.");
  if (total < settings.count)
    blockers.push(
      "Publish " +
        (settings.count - total) +
        " more questions or reduce exam length.",
    );
  if (settings.weighted && !valid)
    blockers.push("Save weights totalling 100% for every domain in Blueprint.");
  for (const d of rows) {
    if (d.needed !== undefined && d.needed > d.published)
      blockers.push(
        d.title +
          " needs " +
          (d.needed - d.published) +
          " more published questions.",
      );
    if (d.needed === 0)
      warnings.push(d.title + " receives no questions at this length.");
    else if (!d.published && !settings.weighted)
      warnings.push(d.title + " has no published questions.");
    else if (
      settings.adaptive &&
      d.published &&
      (!d.easy || !d.medium || !d.hard)
    )
      warnings.push(d.title + " has limited adaptive difficulty coverage.");
  }
  if (settings.readiness < settings.benchmark)
    warnings.push("Readiness is below the practice benchmark.");
  return { total, rows, blockers, warnings, valid };
}
