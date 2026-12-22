// Plain explanations of what the published posts have done. Nothing is claimed from too few.
export const MIN_RESULTS = 20; // the worker changes the plan from the same count (engine/learning.py)
export const MIN_GROUP = 3; // a kind of post with fewer is not compared

export type Result = { postId: string; kind: string; reach: number; actions: number };

export function summarize(rows: Result[]) {
  const usable = rows.filter((r) => r.reach > 0);
  if (usable.length < MIN_RESULTS) {
    return { enough: false as const, have: usable.length, need: MIN_RESULTS };
  }
  const rate = (list: Result[]) => list.reduce((sum, r) => sum + r.actions / r.reach, 0) / list.length;
  const overall = rate(usable);
  const groups = [...new Set(usable.map((r) => r.kind))]
    .map((kind) => usable.filter((r) => r.kind === kind))
    .filter((list) => list.length >= MIN_GROUP)
    .map((list) => {
      const own = rate(list);
      const against = overall > 0 ? own / overall : 1;
      return {
        kind: list[0].kind, posts: list.length, rate: own,
        verdict: against >= 1.2 ? 'does better than usual' : against <= 0.8 ? 'does worse than usual' : 'is about usual',
      };
    })
    .sort((a, b) => b.rate - a.rate);
  return { enough: true as const, have: usable.length, overall, groups };
}
