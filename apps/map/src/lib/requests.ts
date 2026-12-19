/**
 * The requests of the flow view: the cases whose request took the way
 * played (RootRequests, which the build finds by running every case on the
 * live OP), found for a ready-made way, and the words the view shows a
 * request and an answer with. Nothing here touches the DOM or fetches.
 */
import type { RequestScenario } from '@maronn-openid-connect/test-catalog/premises';
import type { MapFeature, RequestParam, RootRequests, Selection, WayRequests } from '../types';
import { featureOf } from './model';

/**
 * The cases a ready-made way was seen taken by, found by its exact kind,
 * target and name: several ways can reach the same node, and a way no
 * case's request took has none.
 */
export function wayRequestsOf(requests: RootRequests | undefined, selection: Pick<Selection, 'kind' | 'name' | 'target'> | undefined): WayRequests | undefined {
  if (requests === undefined || selection === undefined) return undefined;
  return requests.ways.find((way) => way.kind === selection.kind && way.target === selection.target && way.name === selection.name);
}

/** The cases of one feature at an endpoint, as the case select groups them (see caseGroups). */
export interface CaseGroup {
  /** The feature's id; undefined for the cases every generated OP answers. */
  feature: string | undefined;
  /** The group's name in the select: the feature as its badge names it, and whether it is off. */
  label: string;
  /** Whether the feature is on in the configuration the map shows; true for the cases of no feature. */
  on: boolean;
  /** The cases, the ones answered as asked first, the ones that fail after, each in the catalog's order. */
  cases: readonly RequestScenario[];
}

/** Whether a case expects the request refused: an error status or an OAuth error (a redirect carrying `login_required`). */
export function expectsFailure(scenario: RequestScenario): boolean {
  return scenario.expected.status >= 400 || scenario.expected.error !== undefined;
}

/** A case's option in the select: its title and the response it expects (`… → 400 invalid_grant`). */
export function caseOptionLabel(scenario: RequestScenario): string {
  const { status, error } = scenario.expected;
  return `${scenario.title} → ${status}${error === undefined ? '' : ` ${error}`}`;
}

/**
 * The cases of an endpoint grouped by the feature they exercise, so the
 * select says which feature each case reads: first the cases of no feature,
 * then those of the features that are on, then those of the features that
 * are off, each in the order the catalog first names them. Within a group,
 * the cases answered as asked come before the ones refused.
 */
export function caseGroups(scenarios: readonly RequestScenario[], features: readonly MapFeature[], enabled: ReadonlySet<string>): CaseGroup[] {
  const byFeature = new Map<string | undefined, RequestScenario[]>();
  for (const scenario of scenarios) {
    const id = scenario.feature === undefined ? undefined : (featureOf(features, scenario.feature)?.id ?? scenario.feature);
    const list = byFeature.get(id) ?? [];
    list.push(scenario);
    byFeature.set(id, list);
  }
  const groups = [...byFeature].map(([feature, list]): CaseGroup => {
    const entry = featureOf(features, feature);
    const on = feature === undefined || enabled.has(feature);
    const name = feature === undefined ? '常に生成される処理' : entry?.tier === 'stable' ? `${feature}（既定）` : `--enable ${feature}`;
    const cases = [...list.filter((scenario) => !expectsFailure(scenario)), ...list.filter(expectsFailure)];
    return { feature, label: on ? name : `${name}（いまはオフ）`, on, cases };
  });
  const rank = (group: CaseGroup) => (group.feature === undefined ? 0 : group.on ? 1 : 2);
  return groups.map((group, index) => ({ group, index })).sort((a, b) => rank(a.group) - rank(b.group) || a.index - b.index).map(({ group }) => group);
}

/** Where a parameter was sent, in words. */
export const PARAM_PLACES: Record<RequestParam['in'], string> = { query: 'クエリ', form: 'フォーム', json: 'JSON' };

/** The reason phrases of the statuses an OP answers with. */
const REASONS: Readonly<Record<number, string>> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
  302: 'Found',
  303: 'See Other',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  415: 'Unsupported Media Type',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

/** The status of a response with its reason phrase: its own, else the usual one (`401 Unauthorized`). */
export function statusLine(example: { status: number; statusText?: string | undefined }): string {
  const reason = example.statusText !== undefined && example.statusText !== '' ? example.statusText : REASONS[example.status];
  return reason === undefined ? String(example.status) : `${example.status} ${reason}`;
}

/**
 * A body short enough to read on one line beside its status, as the line
 * above the flow's chart shows it: a JSON body written without spaces
 * (`{"active":false}`), other text as it is; undefined for none, an empty
 * one, one of several lines, or one longer than `max` characters. Two
 * answers of the same status (an introspected token active or not) differ
 * there.
 */
export function briefBody(body: string | undefined, max = 60): string | undefined {
  if (body === undefined) return undefined;
  let text = body.trim();
  try {
    text = JSON.stringify(JSON.parse(text));
  } catch {
    // Not JSON: the text as it is.
  }
  return text === '' || text.length > max || /[\r\n]/.test(text) ? undefined : text;
}

/** How a response reads at a glance: an answer, a redirect, or an error. */
export function statusTone(status: number): 'ok' | 'redirect' | 'error' {
  if (status >= 400) return 'error';
  return status >= 300 ? 'redirect' : 'ok';
}


/** The client a Basic Authorization header names, decoded (`Basic Y2xpZW50LTE6…` → client-1); none for another scheme or a value that is not Basic credentials. */
export function basicCredentials(value: string): { client: string } | undefined {
  const match = /^basic\s+([A-Za-z0-9+/=]+)$/i.exec(value.trim());
  if (match === null) return undefined;
  let decoded: string;
  try {
    decoded = atob(match[1] as string);
  } catch {
    return undefined;
  }
  const colon = decoded.indexOf(':');
  if (colon <= 0) return undefined;
  const client = decoded.slice(0, colon);
  try {
    return { client: decodeURIComponent(client) };
  } catch {
    return { client };
  }
}

