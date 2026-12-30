/**
 * Feature ownership is deliberately local: generator-owned directories and
 * the steps of a pipeline, never everything a feature happens to call. Library modules
 * under a feature's own directory are its implementation, not generated files.
 */
import type { StepRange } from '@maronn-openid-connect/code-graph';
import type { FeatureRange } from './model.js';

/** The registered feature that owns a provider file or a dedicated library directory. */
export function featureOfPath(path: string, features: readonly { id: string }[]): string | undefined {
  const normalized = path.replaceAll('\\', '/');
  const id = /(?:^|\/)features\/([^/]+)\//.exec(normalized)?.[1]
    ?? /(?:^|\/)app\/\(([^/]+)\)\//.exec(normalized)?.[1]
    ?? /(?:^|\/)packages\/experimental\/src\/([^/]+)\//.exec(normalized)?.[1]
    ?? (/(?:^|\/)packages\/google-login\/src\//.test(normalized) ? 'google-login' : undefined);
  return features.find((feature) => feature.id === id)?.id;
}

/** The lines of a file features own: every line of one a feature owns whole, else the steps of features among those it runs (the ranges the generator cuts it at). */
export function sourceFeatureRanges(
  path: string,
  code: string,
  features: readonly { id: string }[],
  steps: readonly StepRange[],
  owner = featureOfPath(path, features),
): FeatureRange[] {
  if (owner !== undefined) {
    const lines = code.split('\n');
    if (lines.at(-1) === '') lines.pop();
    return lines.length === 0 ? [] : [{ feature: owner, lines: [1, lines.length] }];
  }
  const known = new Set(features.map((feature) => feature.id));
  const ranges = (list: readonly StepRange[]): FeatureRange[] => list.flatMap(({ feature, start, end, steps: inside = [] }) => [
    ...(feature === undefined || !known.has(feature) ? [] : [{ feature, lines: [start, end] as [number, number] }]),
    ...ranges(inside),
  ]);
  return ranges(steps);
}
