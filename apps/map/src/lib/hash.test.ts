import { describe, expect, it } from 'vitest';
import type { FlowEndpoint, FunctionEntry, MapData, OpFlow } from '../types';
import { buildHash, parseHash, parseTrace, traceHash, type View } from './hash';
import { EMPTY_TRACE, type TraceState } from './trace';

const token = { id: 'token', steps: [{ id: 'respond' }], root: 'endpoint:token' } as unknown as FlowEndpoint;
const authorize = { id: 'authorize', steps: [], root: 'endpoint:authorize' } as unknown as FlowEndpoint;
const flow = { endpoints: [token, authorize] } as unknown as OpFlow;
function card(id: string, name: string): FunctionEntry {
  const [root, rest] = id.split(':') as [string, string];
  return { id, name, package: root, module: rest.split('#')[0] as string, line: 1, exported: true, kind: 'other', summary: '', calls: [], calledBy: [], sites: [], frame: '' };
}
const data = {
  frameworks: ['hono', 'nextjs'],
  flows: { hono: flow, nextjs: flow },
  functions: {
    'core:b.ts#isForm': card('core:b.ts#isForm', 'isForm'),
    'hono:oidc-provider/x.ts#split': card('hono:oidc-provider/x.ts#split', 'split'),
    'core:y.ts#split': card('core:y.ts#split', 'split'),
  },
} as unknown as MapData;
const defaults: View = { framework: 'hono', endpoint: null, step: null, fn: null, trace: EMPTY_TRACE };

describe('the trace in a hash', () => {
  it('should write the frames opened, each choice, the errors and the focus, and read them back', () => {
    const trace: TraceState = { open: ['s4', 's4.s2t0'], choices: [{ 's4.s1': 'true', s12: 'nullish' }, { s3: 'c1' }], errors: true, focus: 's4' };
    const hash = traceHash(trace);
    expect(hash).toBe('/s4/s4.s2t0;d=s4.s1:true,s12:nullish;d=s3:c1;e;f=s4');
    expect(parseTrace(hash)).toEqual(trace);
    expect(traceHash(EMPTY_TRACE)).toBe('');
  });

  it('should keep the flow view of a trace, and leave it out of the hash of a trace shown as its outline', () => {
    const trace: TraceState = { open: ['s4'], choices: [{ s3: 'c1' }], errors: false, focus: 's4', flow: true };
    expect(traceHash(trace)).toBe('/s4;d=s3:c1;f=s4;p');
    expect(parseTrace('/s4;d=s3:c1;f=s4;p')).toEqual(trace);
    expect(traceHash({ ...trace, flow: false })).toBe('/s4;d=s3:c1;f=s4');
    expect(parseTrace(';p')).toEqual({ ...EMPTY_TRACE, flow: true });
  });

  it('should round-trip the explicit code path independently of its decisions', () => {
    const way = '["exit","s0","既定の応答 / a;b"]';
    const trace: TraceState = { ...EMPTY_TRACE, way, flow: true };
    expect(traceHash(trace)).toBe(`;w=${encodeURIComponent(way)};p`);
    expect(parseTrace(traceHash(trace))).toEqual(trace);
  });

  it('should read a side to its end, a colon in it kept, and drop what is not a frame', () => {
    expect(parseTrace("/s1/../x y;d=s0:case 'a:b'")).toEqual({ open: ['s1'], choices: [{ s0: "case 'a:b'" }], errors: false, focus: '' });
  });
});

describe('the choice of a preview in a hash', () => {
  it('should leave out the choice a preview\'s replay gave, which a reload cannot preview again, but keep the reader\'s own choice and an exchange sent', () => {
    const previewed = { s3: 'c1', s5: 'false' };
    const trace: TraceState = { ...EMPTY_TRACE, open: ['s4'], choices: [previewed], flow: true, request: 'userinfo-bearer-get', previewed };

    expect(traceHash(trace)).toBe('/s4;p;r=userinfo-bearer-get');
    expect(parseTrace(traceHash(trace))).toEqual({ ...EMPTY_TRACE, open: ['s4'], flow: true, request: 'userinfo-bearer-get' });
    // The reader took another side: the choice is the reader's own.
    expect(traceHash({ ...trace, choices: [{ ...previewed, s5: 'true' }] })).toBe('/s4;d=s3:c1,s5:true;p;r=userinfo-bearer-get');
    // The way of a request sent is kept with its exchange.
    expect(traceHash({ ...trace, previewed: undefined, exchange: 'x4' })).toBe('/s4;d=s3:c1,s5:false;p;r=userinfo-bearer-get;x=x4');
  });
});

describe('the exchange in a hash', () => {
  it('should write the exchange the flow view replays after the case, and read it back', () => {
    const trace: TraceState = { ...EMPTY_TRACE, flow: true, request: 'token-authorization-code', exchange: 'x12' };
    expect(traceHash(trace)).toBe(';p;r=token-authorization-code;x=x12');
    expect(parseTrace(traceHash(trace))).toEqual(trace);
  });

  it('should open an exchange of another endpoint from a link to its flow, and ignore an empty one', () => {
    const view: View = { ...defaults, endpoint: 'token', trace: { ...EMPTY_TRACE, flow: true, exchange: 'x7' } };
    expect(buildHash(view, data)).toBe('hono--token;p;x=x7');
    expect(parseHash('#hono--token;p;x=x7', data, defaults)).toEqual(view);
    expect(parseTrace(';p;x=')).toEqual({ ...EMPTY_TRACE, flow: true });
  });
});

describe('the view in a hash', () => {
  it('should restore a selected request on reload without a code path', () => {
    const view: View = { ...defaults, endpoint: 'authorize', trace: { ...EMPTY_TRACE, flow: true, request: 'authorize-request-object' } };
    expect(buildHash(view, data)).toBe('hono--authorize;p;r=authorize-request-object');
    expect(parseHash('#hono--authorize;p;r=authorize-request-object', data, defaults)).toEqual(view);
  });

  it('should round-trip an endpoint, a step and the trace of its page', () => {
    const view: View = { framework: 'nextjs', endpoint: 'token', step: 'respond', fn: null, trace: { open: ['s0b1s0'], choices: [{ s0b8s0: 'nullish' }], errors: false, focus: '' } };
    expect(buildHash(view, data)).toBe('nextjs--token--respond/s0b1s0;d=s0b8s0:nullish');
    expect(parseHash('#nextjs--token--respond/s0b1s0;d=s0b8s0:nullish', data, defaults)).toEqual(view);
  });

  it('should round-trip a function by its name, and by its package and module when the name is shared', () => {
    expect(buildHash({ ...defaults, fn: 'core:b.ts#isForm' }, data)).toBe('hono--fn--isForm');
    expect(parseHash('#hono--fn--isForm/s1', data, defaults)).toEqual({ ...defaults, fn: 'core:b.ts#isForm', trace: { ...EMPTY_TRACE, open: ['s1'] } });
    expect(buildHash({ ...defaults, fn: 'hono:oidc-provider/x.ts#split' }, data)).toBe('hono--fn--split--hono--oidc-provider%2Fx.ts');
    expect(parseHash('#hono--fn--split--hono--oidc-provider%2Fx.ts', data, defaults).fn).toBe('hono:oidc-provider/x.ts#split');
  });

  it('should round-trip the page of the changes of the pull request, and read #changes alone', () => {
    const changes = { ...defaults, framework: 'nextjs', changes: true };
    expect(buildHash(changes, data)).toBe('nextjs--changes');
    expect(parseHash('#nextjs--changes', data, defaults)).toEqual(changes);
    expect(parseHash('#changes', data, defaults)).toEqual({ ...defaults, changes: true });
  });

  it('should keep the defaults for a hash that names nothing known', () => {
    expect(parseHash('#nope--token', data, defaults)).toEqual(defaults);
    expect(parseHash('#hono--nope', data, defaults)).toEqual({ ...defaults, framework: 'hono' });
    expect(parseHash('#fn--nope', data, defaults)).toEqual(defaults);
  });

  it('should link the unresolved wiring inventory independently of a PR and an endpoint', () => {
    const wiring = { ...defaults, framework: 'nextjs', wiring: true };
    expect(buildHash(wiring, data)).toBe('nextjs--wiring');
    expect(parseHash('#nextjs--wiring', data, defaults)).toEqual(wiring);
    expect(parseHash('#wiring', data, defaults)).toEqual({ ...defaults, wiring: true });
  });

  it('should open the default view for an old link to the list of the tests, which moved to its own page', () => {
    expect(parseHash('#tests', data, defaults)).toEqual(defaults);
    expect(parseHash('#nextjs--tests', data, defaults)).toEqual({ ...defaults, framework: 'nextjs' });
  });
});

describe('the generated code in a hash', () => {
  const made = (framework: string, path: string, name: string) => ({ id: `generated-${framework}:${path}#${name}`, name, framework, path, key: `${path}#${name}`, start: 1, end: 2, changedBy: ['cli:generate.ts#transformPipeline'] });
  const entries = ['hono', 'nextjs'].flatMap((framework) => [made(framework, 'token/pipeline.ts', 'token'), made(framework, 'a/pipeline.ts', 'run'), made(framework, 'b/pipeline.ts', 'run')]);
  const withGenerated = { ...data, generated: { functions: Object.fromEntries(entries.map((entry) => [entry.id, entry])), cli: {} } } as MapData;

  it('should round-trip the list, a function by its name, and one whose name is shared by its module too', () => {
    const list: View = { ...defaults, generated: '' };
    const token: View = { ...defaults, framework: 'nextjs', generated: 'token/pipeline.ts#token' };
    const shared: View = { ...defaults, generated: 'b/pipeline.ts#run' };
    expect([list, token, shared].map((view) => buildHash(view, withGenerated))).toEqual(['hono--generated', 'nextjs--generated--token', 'hono--generated--run--b%2Fpipeline.ts']);
    expect(['#hono--generated', '#nextjs--generated--token', '#hono--generated--run--b%2Fpipeline.ts'].map((hash) => parseHash(hash, withGenerated, defaults))).toEqual([list, token, shared]);
  });

  it('should open the list for a function the CLI does not change', () => {
    expect(parseHash('#hono--generated--nothing', withGenerated, defaults).generated).toBe('');
  });
});

describe('the history in a hash', () => {
  it('should write the list and a change, and read them back with or without the framework', () => {
    const list: View = { ...defaults, history: '' };
    const one: View = { ...defaults, framework: 'nextjs', history: 'pr-207' };
    expect([buildHash(list, data), buildHash(one, data), parseHash('#nextjs--history--pr-207', data, defaults).history, parseHash('#history--7eef525b', data, defaults).history, parseHash('#hono--history', data, defaults).history, parseHash('#hono--history--nonsense', data, defaults).history]).toEqual([
      'hono--history',
      'nextjs--history--pr-207',
      'pr-207',
      '7eef525b',
      '',
      '',
    ]);
  });
});
