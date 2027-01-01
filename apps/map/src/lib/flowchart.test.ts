import { describe, expect, it } from 'vitest';
import type { NodeValue, ValueSummary } from '@maronn-openid-connect/map-analysis/traced';
import type { FlowTree, TreeNode } from '../types';
import { boxOf, frameDiagram, type Diagram } from './diagram';
import { chartWay, decisionLines, DECISION_WIDTH, flowChart, layoutChart, wayAt, type Chart, type ChartNode } from './flowchart';
import { LABEL_HEIGHT, labelWidth, type LayoutBox, type LayoutPoint } from './graph';
import { scenesOf, walkTrace } from './playback';
import type { WordSource } from './words';

const fn = (name: string) => `core:f.ts#${name}`;
const call = (id: string, callee: string, extra: Partial<TreeNode> = {}): TreeNode => ({ id, kind: 'call', lines: [2, 2], code: `${callee}(c)`, target: { kind: 'function', id: fn(callee) }, ...extra });
const returned = (id: string, code: string): TreeNode => ({ id, kind: 'return', lines: [3, 3], code });
const thrown = (id: string, error: string): TreeNode => ({ id, kind: 'throw', lines: [3, 3], code: `throw new ${error}`, error });
const guard = (id: string, code: string, yes: TreeNode[]): TreeNode => ({ id, kind: 'if', lines: [4, 6], code, subject: code, form: 'guard', branches: [{ key: 'true', label: '成立', nodes: yes }, { key: 'false', label: '不成立', nodes: [] }] });
const step = (id: string, name: string, label: string, nodes: TreeNode[]): TreeNode => ({ id, kind: 'block', lines: [2, 9], code: `[${id}]`, text: label, step: { id: name, label }, branches: [{ key: 'body', label, nodes }] });
const words: WordSource = {
  functions: {
    [fn('verify')]: { summary: 'クライアントを確かめる。' } as WordSource['functions'][string],
    [fn('f')]: { summary: '関数 f の説明。続き。' } as WordSource['functions'][string],
  },
  members: {},
};

/** An endpoint: a try around four steps (read, check, a dispatch that may answer at once, answer), its catch answering the failure. */
const endpoint: FlowTree = {
  id: 'endpoint:token',
  name: 'POST /token',
  signature: 'POST /token',
  file: 'x',
  lines: [1, 40],
  head: [1, 1],
  nodes: [
    {
      id: 's0',
      kind: 'try',
      lines: [2, 30],
      code: 'try … catch',
      branches: [
        {
          key: 'try',
          label: '例外なし',
          nodes: [
            step('s0b0', 'parse', 'リクエストを読む', [call('s0b0s0', 'parse')]),
            step('s0b1', 'check', 'クライアントを確かめる', [guard('s0b1s0', 'if (!client)', [thrown('s0b1s0t0', 'TokenError(invalid_client)')])]),
            step('s0b2', 'dispatch', 'すぐ応答するか決める', [call('s0b2s0', 'early'), guard('s0b2s1', 'if (early)', [returned('s0b2s1t0', 'return early')])]),
            step('s0b3', 'respond', '応答する', [returned('s0b3s0', 'return respond(c, body)')]),
          ],
        },
        { key: 'catch', label: '例外が起きたとき', nodes: [returned('s0h0', 'return respondError(c, error)')] },
      ],
    },
  ],
};

/** A function: a guard that fails, a call, and a return. */
const fnTree: FlowTree = {
  id: fn('f'),
  name: 'f',
  signature: 'f(client)',
  file: 'core:f.ts',
  lines: [1, 20],
  head: [1, 1],
  nodes: [guard('s0', 'if (!client)', [thrown('s0t0', 'TokenError(invalid_client)')]), call('s1', 'verify'), returned('s2', 'return client')],
};

/** A function that only throws. */
const thrower: FlowTree = { id: fn('fail'), name: 'fail', signature: 'fail()', file: 'core:f.ts', lines: [1, 5], head: [1, 1], nodes: [thrown('s0', 'TokenError(invalid_client)')] };

/** The diagram of a frame as the flow view draws it: steps folded, guards on one line. */
function diagramOf(tree: FlowTree): Diagram {
  return frameDiagram(tree, '', undefined, { words, hasFrame: () => true });
}

/** The nodes of a chart as `id shape: lines | detail` (the detail in full). */
function nodesOf(chart: Chart): string[] {
  return chart.nodes.map((node) => `${node.id} ${node.shape}: ${node.lines.join(' / ')}${node.detail === undefined ? '' : ` | ${node.detailFull ?? node.detail}`}`);
}

/** The arrows of a chart as `from → to label (kind)`. */
function edgesOf(chart: Chart): string[] {
  return chart.edges.map((edge) => `${edge.from} → ${edge.to}${edge.label === undefined ? '' : ` ${edge.label}`} (${edge.kind})`);
}

/** The chart of a decision with four labeled exits, as a switch over the requests of an endpoint reads: the start, the rhombus, and an end for each case. */
function fourExits(): Chart {
  const cases = ['GET /device', 'POST /device', 'GET /device/approve', 'POST /device/approve'];
  const exit = (row: number): ChartNode => ({ id: `x:n:d|${row}`, shape: 'end', title: '応答して終わる', lines: ['応答して終わる'], code: false, detail: `respond${row}(c) を返す`, of: 'n:d', row, ends: [`s0c${row}`], width: 276, height: 48 });
  return {
    key: 'four',
    nodes: [
      { id: 'start', shape: 'start', title: 'GET | POST /device', lines: ['GET | POST /device'], code: false, of: 'start', width: 172, height: 34 },
      { id: 'n:d', shape: 'decision', title: 'どのリクエストか', lines: ['どのリクエストか'], code: false, of: 'n:d', width: DECISION_WIDTH, height: 62 },
      ...cases.map((_, row) => exit(row)),
    ],
    edges: [{ from: 'start', to: 'n:d', kind: 'flow' }, ...cases.map((label, row) => ({ from: 'n:d', to: `x:n:d|${row}`, kind: 'branch' as const, label, side: { node: 's0', side: `case${row}` }, exit: true }))],
    groups: [],
  };
}

/** The chart of two guards in a row whose answers Dagre lays out beside the flow: the answer of the first stands level with the second guard. */
function twoGuards(): Chart {
  const node = (id: string, shape: ChartNode['shape'], width: number, height: number): ChartNode => ({ id, shape, title: id, lines: [id], code: false, of: id, width, height });
  return {
    key: 'guards',
    nodes: [node('start', 'start', 132, 34), node('n:a', 'decision', DECISION_WIDTH, 80), node('n:at', 'end', 300, 48), node('n:b', 'decision', DECISION_WIDTH, 80), node('n:bt', 'end', 300, 48), node('n:c', 'process', 300, 36)],
    edges: [
      { from: 'start', to: 'n:a', kind: 'flow' },
      { from: 'n:a', to: 'n:at', kind: 'branch', label: '成立' },
      { from: 'n:a', to: 'n:b', kind: 'flow', label: '不成立' },
      { from: 'n:b', to: 'n:bt', kind: 'branch', label: '成立' },
      { from: 'n:b', to: 'n:c', kind: 'flow', label: '不成立' },
    ],
    groups: [],
  };
}

/** Whether a leg of an arrow runs through a rectangle, more than 2px inside its border: the share of the leg inside it (clipped as Liang–Barsky does) is not empty. */
function legCrosses(a: LayoutPoint, b: LayoutPoint, box: LayoutBox): boolean {
  let enter = 0;
  let leave = 1;
  const sides: Array<[number, number]> = [
    [a.x - b.x, a.x - (box.x + 2)],
    [b.x - a.x, box.x + box.width - 2 - a.x],
    [a.y - b.y, a.y - (box.y + 2)],
    [b.y - a.y, box.y + box.height - 2 - a.y],
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q <= 0) return false;
    } else if (p < 0) enter = Math.max(enter, q / p);
    else leave = Math.min(leave, q / p);
  }
  return leave - enter > 1e-6;
}

/** Whether two rectangles overlap by more than 1px. */
function rectsOverlap(a: Pick<LayoutBox, 'x' | 'y' | 'width' | 'height'>, b: Pick<LayoutBox, 'x' | 'y' | 'width' | 'height'>): boolean {
  return a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
}

describe('flowChart', () => {
  it('should draw the start as the endpoint, a step as a box of its words alone, and every exit as a terminal of its own', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, start: 'POST /token', answers: true });
    expect(nodesOf(chart)).toEqual([
      'start start: POST /token',
      'n:s0b0 process: リクエストを読む',
      'n:s0b1 process: クライアントを確かめる',
      'n:s0b2 process: すぐ応答するか決める',
      'n:s0b3 process: 応答する',
      'x:n:s0b1|0 failure: 失敗: TokenError(invalid_client)',
      'x:n:s0b2|0 end: 応答して終わる | early を返す',
      'x:n:s0b3|0 end: 応答して終わる | respond(c, body) を返す',
      'x:g:s0|0 end: 応答して終わる | respondError(c, error) を返す',
    ]);
  });

  it('should leave the arrow between two steps that follow one another without words, and label an exit with its side and the way on with the other side', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, start: 'POST /token', answers: true });
    expect(edgesOf(chart)).toEqual([
      'start → n:s0b0 (flow)',
      'n:s0b0 → n:s0b1 (flow)',
      'n:s0b1 → n:s0b2 (flow)',
      'n:s0b2 → n:s0b3 応答なし (flow)',
      'n:s0b1 → x:n:s0b1|0 失敗 (error)',
      'n:s0b2 → x:n:s0b2|0 応答した (branch)',
      'n:s0b3 → x:n:s0b3|0 応答した (branch)',
      'g:s0 → x:g:s0|0 例外 (error)',
    ]);
    expect(chart.edges.filter((edge) => edge.exit === true)).toHaveLength(4);
  });

  it('should say under a box what its statement came to for the request followed, and give a box with no value no second line', () => {
    const values = new Map<string, NodeValue>([
      ['s0b0s0', { kind: 'given', value: { is: 'object', entries: [['grant_type', 'authorization_code']] } }],
      ['s0b2s0', { kind: 'given', value: { is: 'undefined' } }],
    ]);
    const named: FlowTree = JSON.parse(JSON.stringify(endpoint).replace('"early(c)"', '"const early = dispatch(c)"')) as FlowTree;
    const chart = flowChart(diagramOf(named), named, { words, values, start: 'POST /token', answers: true });
    expect(nodesOf(chart).slice(1, 5)).toEqual([
      'n:s0b0 process: リクエストを読む | {grant_type: "authorization_code"}',
      'n:s0b1 process: クライアントを確かめる',
      'n:s0b2 process: すぐ応答するか決める | early = undefined',
      'n:s0b3 process: 応答する',
    ]);
    expect(chart.nodes.filter((node) => node.result === true).map((node) => node.id)).toEqual(['n:s0b0', 'n:s0b2']);
  });

  it('should make a box that says its value as tall as one with two lines, and leave the others at one line', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, values: new Map<string, NodeValue>([['s0b0s0', { kind: 'given', value: 'client-1' }]]), answers: true });
    const heights = ['n:s0b1', 'n:s0b0'].map((id) => chart.nodes.find((node) => node.id === id)?.height ?? 0);
    expect((heights[1] ?? 0) > (heights[0] ?? 0)).toBe(true);
  });

  it('should cut a value too long for its box with an ellipsis, and keep it whole for the card', () => {
    const long: ValueSummary = { is: 'object', entries: [['access_token', 'a'.repeat(60)], ['token_type', 'Bearer']] };
    const node = flowChart(diagramOf(endpoint), endpoint, { words, values: new Map<string, NodeValue>([['s0b0s0', { kind: 'given', value: long }]]), answers: true }).nodes.find((candidate) => candidate.id === 'n:s0b0');
    expect(node?.detail?.endsWith('…')).toBe(true);
    expect(node?.detailFull).toBe(`{access_token: "${'a'.repeat(60)}", token_type: "Bearer"}`);
  });

  it('should say at a return and at a throw the request reached what was handed back and what was thrown, in place of their code', () => {
    const values = new Map<string, NodeValue>([
      ['s2', { kind: 'returned', value: { is: 'object', entries: [['clientId', 'client-1']] } }],
    ]);
    const chart = flowChart(diagramOf(fnTree), fnTree, { words, values });
    expect(nodesOf(chart).filter((line) => line.startsWith('n:s2'))).toEqual(['n:s2 end: 返して終わる | {clientId: "client-1"}']);
    const failed = flowChart(diagramOf(thrower), thrower, { words, values: new Map<string, NodeValue>([['s0', { kind: 'thrown', value: { is: 'object', name: 'TokenError', entries: [['message', 'Unknown client']] } }]]) });
    expect(nodesOf(failed).filter((line) => line.startsWith('n:s0'))).toEqual(['n:s0 failure: 失敗: TokenError(invalid_client) | TokenError: Unknown client']);
  });

  it('should keep the words a value took the place of at a terminal, for its card and its spoken name', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, values: new Map<string, NodeValue>([['s0h0', { kind: 'returned', value: { is: 'object', entries: [['status', 401]] } }]]), answers: true });
    expect(chart.nodes.filter((node) => node.result === true).map((node) => [node.id, node.words, node.detailFull])).toEqual([['x:g:s0|0', 'respondError(c, error) を返す', '{status: 401}']]);
  });

  it('should say at the exit of a box and of a region what the return or the throw the request reached there came to', () => {
    const values = new Map<string, NodeValue>([
      ['s0b1s0t0', { kind: 'thrown', value: { is: 'object', name: 'TokenError', entries: [['message', 'Unknown client']] } }],
      ['s0h0', { kind: 'returned', value: { is: 'object', entries: [['status', 401]] } }],
    ]);
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, values, start: 'POST /token', answers: true });
    expect(nodesOf(chart).filter((line) => line.startsWith('x:'))).toEqual([
      'x:n:s0b1|0 failure: 失敗: TokenError(invalid_client) | TokenError: Unknown client',
      'x:n:s0b2|0 end: 応答して終わる | early を返す',
      'x:n:s0b3|0 end: 応答して終わる | respond(c, body) を返す',
      'x:g:s0|0 end: 応答して終わる | {status: 401}',
    ]);
  });

  it('should keep the exits of the boxes of a region inside it, and put the exit of its catch outside it', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, start: 'POST /token', answers: true });
    expect(chart.groups.map((group) => [group.id, group.title, group.members])).toEqual([['g:s0', '例外を捕まえる範囲', ['x:n:s0b1|0', 'x:n:s0b2|0', 'x:n:s0b3|0', 'n:s0b0', 'n:s0b1', 'n:s0b2', 'n:s0b3']]]);
    expect(chart.nodes.find((node) => node.id === 'x:g:s0|0')?.group).toBeUndefined();
    expect(chart.nodes.find((node) => node.id === 'x:n:s0b2|0')).toMatchObject({ of: 'n:s0b2', row: 0, ends: ['s0b2s1t0'], exitCode: 'return early', group: 'g:s0' });
  });

  it('should draw a guard as a rhombus with its condition, its failure beside it on the arrow of its side, and a return as an end', () => {
    const chart = flowChart(diagramOf(fnTree), fnTree, { words });
    expect(nodesOf(chart)).toEqual([
      'start start: f(client) | 関数 f の説明',
      'n:s0 decision: !client',
      'n:s1 process: クライアントを確かめる',
      'n:s2 end: 返して終わる | client を返す',
      'x:n:s0|0 failure: 失敗: TokenError(invalid_client)',
    ]);
    expect(edgesOf(chart)).toEqual(['start → n:s0 (flow)', 'n:s0 → n:s1 不成立 (flow)', 'n:s1 → n:s2 (flow)', 'n:s0 → x:n:s0|0 成立 (error)']);
    expect(chart.edges[1]?.side).toEqual({ node: 's0', side: 'false' });
  });
});

describe('decisionLines', () => {
  it('should keep a short condition on one line and wrap a long one into two lines, the first one whole', () => {
    expect(decisionLines('!client', true)).toEqual(['!client']);
    const lines = decisionLines('「Content-Type がフォームの形式」が成り立たないか、ボディが空のとき', false);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.endsWith('…')).toBe(false);
    expect(lines.join('').replace('…', '').length).toBeGreaterThan(20);
  });
});

describe('layoutChart', () => {
  it('should put every exit beside the box it leaves, at its height, and keep the flow in one column', () => {
    const chart = flowChart(diagramOf(endpoint), endpoint, { words, start: 'POST /token', answers: true });
    const placed = layoutChart(chart);
    const at = new Map(placed.boxes.map((box) => [box.id, box]));
    const middle = (id: string) => (at.get(id)?.y ?? 0) + (at.get(id)?.height ?? 0) / 2;
    const flow = ['n:s0b0', 'n:s0b1', 'n:s0b2', 'n:s0b3'].map((id) => at.get(id)?.x);
    expect(new Set(flow).size).toBe(1);
    for (const exit of ['n:s0b1', 'n:s0b2', 'n:s0b3']) {
      expect(Math.abs(middle(`x:${exit}|0`) - middle(exit))).toBeLessThan(1);
      expect(at.get(`x:${exit}|0`)?.x).toBeGreaterThan((at.get(exit)?.x ?? 0) + (at.get(exit)?.width ?? 0));
    }
    // The exit of the catch goes after the region, and the region holds the exits of its boxes.
    const region = placed.groups.find((group) => group.id === 'g:s0');
    expect(at.get('x:g:s0|0')?.y).toBeGreaterThan((region?.y ?? 0) + (region?.height ?? 0));
    for (const exit of ['x:n:s0b1|0', 'x:n:s0b2|0', 'x:n:s0b3|0']) expect((at.get(exit)?.x ?? 0) + (at.get(exit)?.width ?? 0)).toBeLessThanOrEqual((region?.x ?? 0) + (region?.width ?? 0));
    // No two nodes overlap, and every arrow is drawn.
    const overlapping = placed.boxes.flatMap((a, index) => placed.boxes.slice(index + 1).filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).map((b) => `${a.id}×${b.id}`));
    expect(overlapping).toEqual([]);
    expect(placed.arrows.map((arrow) => arrow.index)).toEqual(chart.edges.map((_, index) => index));
  });

  for (const direction of ['TB', 'LR'] as const) {
    it(`should stack the exits of a decision with four of them beside it, reached by turning arrows that pass no node and labels that cover none (${direction})`, () => {
      const chart = fourExits();
      const placed = layoutChart(chart, direction);
      const at = new Map(placed.boxes.map((box) => [box.id, box]));
      const rhombus = at.get('n:d') as LayoutBox;
      const tb = direction === 'TB';
      // No leg of an arrow runs through a node but its two ends, and no label covers a node or another label.
      const crossing = placed.arrows.flatMap((arrow) => {
        const edge = chart.edges[arrow.index];
        return placed.boxes.filter((box) => box.id !== edge?.from && box.id !== edge?.to && arrow.points.some((point, index) => index > 0 && legCrosses(arrow.points[index - 1] as LayoutPoint, point, box))).map((box) => `${edge?.to} × ${box.id}`);
      });
      expect(crossing).toEqual([]);
      const labels = placed.arrows.flatMap((arrow) => (arrow.label === undefined ? [] : [{ text: arrow.label.text, x: arrow.label.x - arrow.label.width / 2, y: arrow.label.y - arrow.label.height / 2, width: arrow.label.width, height: arrow.label.height }]));
      const covered = labels.flatMap((label, index) => [...placed.boxes, ...labels.slice(index + 1)].filter((other) => rectsOverlap(label, other)).map((other) => `${label.text} × ${'id' in other ? other.id : other.text}`));
      expect(covered).toEqual([]);
      // Two exits stand level with the rhombus on either side, reached from its side corners; the other two are stacked after them along the flow, one on each side, and reached by an arrow that turns, its label level with the exit.
      const middle = (box: LayoutBox) => (tb ? box.y + box.height / 2 : box.x + box.width / 2);
      const exits = [0, 1, 2, 3].map((row) => at.get(`x:n:d|${row}`) as LayoutBox);
      const level = exits.filter((exit) => Math.abs(middle(exit) - middle(rhombus)) < 1);
      expect(level).toHaveLength(2);
      expect(exits.filter((exit) => middle(exit) > middle(rhombus) + 1)).toHaveLength(2);
      for (const exit of exits) {
        const near = tb ? Math.max(exit.x - (rhombus.x + rhombus.width), rhombus.x - (exit.x + exit.width)) : Math.max(exit.y - (rhombus.y + rhombus.height), rhombus.y - (exit.y + exit.height));
        const arrow = placed.arrows.find((candidate) => chart.edges[candidate.index]?.to === exit.id);
        const label = arrow?.label;
        // Beside the rhombus across the flow, no further out than its arrow needs to hold the label (with the little way out of an arrow that turns).
        expect(near).toBeGreaterThan(0);
        expect(near).toBeLessThanOrEqual(Math.max(40, (tb ? labelWidth(label?.text ?? '') : LABEL_HEIGHT) + 2 * 12 + 8));
        if (level.includes(exit)) {
          expect(arrow?.points).toHaveLength(2);
          expect(arrow?.points[0]).toEqual(tb ? { x: exit.x > rhombus.x ? rhombus.x + rhombus.width : rhombus.x, y: middle(rhombus) } : { x: middle(rhombus), y: exit.y > rhombus.y ? rhombus.y + rhombus.height : rhombus.y });
        } else {
          expect(arrow?.points).toHaveLength(4);
          expect(tb ? label?.y : label?.x).toBe(middle(exit));
        }
      }
      expect(new Set(exits.map((exit) => (tb ? exit.x > rhombus.x : exit.y > rhombus.y))).size).toBe(2);
    });
  }

  it('should leave a rhombus at the corner of the side Dagre leaves it from, so the first leg passes the answer of the guard before', () => {
    const chart = twoGuards();
    const placed = layoutChart(chart);
    const at = new Map(placed.boxes.map((box) => [box.id, box]));
    const guard = at.get('n:b') as LayoutBox;
    const before = at.get('n:at') as LayoutBox;
    const arrow = placed.arrows.find((candidate) => chart.edges[candidate.index]?.to === 'n:bt');
    const points = arrow?.points ?? [];
    // Dagre leaves the guard downward: the arrow starts at its bottom corner, not at the corner of the side the answer stands on.
    expect(points[0]).toEqual({ x: guard.x + guard.width / 2, y: guard.y + guard.height });
    // The answer of the guard before stands level with this guard on that side, and no leg runs through it.
    expect(before.x).toBeGreaterThan(guard.x + guard.width);
    expect(before.y).toBeLessThan(guard.y + guard.height);
    expect(points.some((point, index) => index > 0 && legCrosses(points[index - 1] as LayoutPoint, point, before))).toBe(false);
  });

  it('should meet a rhombus at its corners', () => {
    const chart = flowChart(diagramOf(fnTree), fnTree, { words });
    const placed = layoutChart(chart);
    const rhombus = placed.boxes.find((box) => box.id === 'n:s0');
    const into = placed.arrows.find((arrow) => chart.edges[arrow.index]?.to === 'n:s0');
    const side = placed.arrows.find((arrow) => chart.edges[arrow.index]?.to === 'x:n:s0|0');
    expect(rhombus?.width).toBe(DECISION_WIDTH);
    expect(into?.points.at(-1)).toEqual({ x: (rhombus?.x ?? 0) + (rhombus?.width ?? 0) / 2, y: rhombus?.y });
    expect(side?.points[0]).toEqual({ x: (rhombus?.x ?? 0) + (rhombus?.width ?? 0), y: (rhombus?.y ?? 0) + (rhombus?.height ?? 0) / 2 });
  });
});

describe('chartWay', () => {
  const diagram = diagramOf(endpoint);
  const chart = flowChart(diagram, endpoint, { words, start: 'POST /token', answers: true });
  /** The scenes of a walk of the endpoint along a choice, a scene a node of the chart. */
  const scenesFor = (decisions: Record<string, string>) => scenesOf(walkTrace(endpoint, decisions, { open: [], trees: new Map() }), (stop) => boxOf(diagram, stop.node.id)?.id);

  it('should take the request in at the start, along the arrows between its scenes, and out at the exit its last scene ends at', () => {
    const scenes = scenesFor({});
    const way = chartWay(chart, scenes, '');
    expect(scenes.map((scene) => scene.shape)).toEqual(['n:s0b0', 'n:s0b1', 'n:s0b2', 'n:s0b3']);
    expect([...way.nodes.keys()]).toEqual(['start', 'n:s0b0', 'n:s0b1', 'n:s0b2', 'n:s0b3', 'x:n:s0b3|0']);
    expect([...way.edges].map(([edge, scene]) => `${edgesOf(chart)[edge]} @${scene}`)).toEqual([
      'start → n:s0b0 (flow) @0',
      'n:s0b0 → n:s0b1 (flow) @1',
      'n:s0b1 → n:s0b2 (flow) @2',
      'n:s0b2 → n:s0b3 応答なし (flow) @3',
      'n:s0b3 → x:n:s0b3|0 応答した (branch) @3',
    ]);
    expect([...way.exits]).toEqual([[3, 'x:n:s0b3|0']]);
  });

  it('should end at the failure of a box and then at the exit of the catch that takes it', () => {
    const scenes = scenesFor({ s0b1s0: 'true' });
    const way = chartWay(chart, scenes, '');
    expect(scenes.map((scene) => [scene.shape, scene.tone])).toEqual([
      ['n:s0b0', 'normal'],
      ['n:s0b1', 'error'],
      ['g:s0', 'caught'],
    ]);
    expect([...way.exits]).toEqual([
      [1, 'x:n:s0b1|0'],
      [2, 'x:g:s0|0'],
    ]);
  });

  it('should tell the nodes and the arrows taken, travelled and ahead at a scene, the start staying taken', () => {
    const way = chartWay(chart, scenesFor({}), '');
    const at = wayAt(way, 1);
    expect(Object.fromEntries(at.nodes)).toEqual({ start: 'visited', 'n:s0b0': 'visited', 'n:s0b1': 'current', 'n:s0b2': 'ahead', 'n:s0b3': 'ahead', 'x:n:s0b3|0': 'ahead' });
    expect([...at.edges.values()]).toEqual(['taken', 'travel', 'ahead', 'ahead', 'ahead']);
    expect(Object.fromEntries(wayAt(way, 3).nodes)).toMatchObject({ 'n:s0b3': 'current', 'x:n:s0b3|0': 'exit' });
  });

  it('should leave a frame with no scene in it without a way', () => {
    const way = chartWay(chart, scenesFor({}), 'other');
    expect(way.nodes.size + way.edges.size + way.exits.size).toBe(0);
  });
});
