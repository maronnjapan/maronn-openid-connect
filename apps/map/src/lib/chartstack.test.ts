import { describe, expect, it } from 'vitest';
import type { Rect } from './camera';
import { callToward, framesTo, STACK_GAP, stackCharts, unionOf } from './chartstack';
import type { ChartLayout } from './flowchart';

/** A layout of a start and the boxes given, on a canvas of a size. */
const layout = (width: number, height: number, boxes: Array<Rect & { id: string }>, groups: Array<Rect & { id: string }> = [], arrows: ChartLayout['arrows'] = []): ChartLayout => ({ width, height, boxes, groups, arrows });
const box = (id: string, x: number, y: number, width = 300, height = 56): Rect & { id: string } => ({ id, x, y, width, height });

// A root of a start and three steps in a column inside a region as wide as its widest row, the second step's, which has an exit beside it;
// a callee of a start and two boxes; a callee of that callee.
const region = { id: 'g:s9', x: 12, y: 100, width: 676, height: 400 };
const root = layout(700, 520, [box('start', 24, 24, 300, 48), box('n:s0', 24, 120), box('n:s1', 24, 240), box('x:n:s1|0', 384, 240, 280), box('n:s2', 24, 360)], [region]);
const inner = layout(360, 300, [box('start', 24, 24, 300, 48), box('n:s0', 24, 120), box('n:s1', 24, 220)]);
const innermost = layout(348, 200, [box('start', 24, 24, 300, 48), box('n:s0', 24, 120)]);

/** Whether two rectangles share any area. */
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** The boxes of a layout, where a chart of a stack stands. */
const boxesAt = (chart: ChartLayout, at: Rect): Rect[] => chart.boxes.map((item) => ({ x: item.x + at.x, y: item.y + at.y, width: item.width, height: item.height }));
const middleY = (rect: Rect) => rect.y + rect.height / 2;
const middleX = (rect: Rect) => rect.x + rect.width / 2;

describe('stackCharts', () => {
  it('should leave a chart alone on the canvas where its layout puts it', () => {
    expect(stackCharts([{ layout: root }])).toEqual({ width: 700, height: 520, charts: [{ x: 0, y: 0, width: 700, height: 520 }], links: [] });
  });

  it('should put the inside of a call right beside the node of the call, its start level with it, on the empty room of the chart that calls it', () => {
    const stack = stackCharts([{ layout: root }, { layout: inner, via: 'n:s2' }]);
    const [outer, within] = stack.charts as [Rect, Rect];

    expect(outer).toEqual({ x: 0, y: 0, width: 700, height: 520 });
    // A gap past the right edge of the node of the call (24 + 300), though the chart is 700 wide: nothing stands beside its third step.
    expect(within.x).toBe(324 + STACK_GAP);
    // The start of the inside (24 + 48 / 2 down its chart) is level with the middle of the node of the call (360 + 56 / 2).
    expect(within.y + 48).toBe(388);
    // It stands on the region of the caller, a background, and on none of its nodes.
    expect(overlap(within, region)).toBe(true);
    expect(boxesAt(root, outer).some((item) => overlap(item, within))).toBe(false);
    expect([stack.width, stack.height]).toEqual([324 + STACK_GAP + 360, 340 + 300]);
  });

  it('should stand past the exit beside the node of the call, and past an exit in any row it spans', () => {
    // The exit beside the second step ends at 664. The inside of the first step's call is 300 tall: it spans the second step's row.
    const beside = stackCharts([{ layout: root }, { layout: inner, via: 'n:s1' }]);
    const above = stackCharts([{ layout: root }, { layout: inner, via: 'n:s0' }]);

    expect(beside.charts[1]).toEqual({ x: 664 + STACK_GAP, y: 220, width: 360, height: 300 });
    expect(above.charts[1]).toEqual({ x: 664 + STACK_GAP, y: 100, width: 360, height: 300 });
    // One short enough to end above the second step's row stands beside its call.
    const short = layout(348, 110, [box('start', 24, 24, 300, 48)]);
    expect(stackCharts([{ layout: root }, { layout: short, via: 'n:s0' }]).charts[1]).toEqual({ x: 324 + STACK_GAP, y: 100, width: 348, height: 110 });
  });

  it('should stand past the arrows and the labels of the rows it spans', () => {
    // An arrow leaves the third step to the right and turns down, with a label on it.
    const arrow = { index: 0, kind: 'branch' as const, d: '', points: [{ x: 324, y: 388 }, { x: 500, y: 388 }, { x: 500, y: 470 }], label: { text: '成立', x: 560, y: 388, width: 60, height: 20 } };
    const arrowed = layout(700, 520, root.boxes, root.groups, [arrow]);
    const unlabeled = layout(700, 520, root.boxes, root.groups, [{ index: arrow.index, kind: arrow.kind, d: arrow.d, points: arrow.points }]);

    expect(stackCharts([{ layout: arrowed }, { layout: inner, via: 'n:s2' }]).charts[1]?.x).toBe(560 + 30 + STACK_GAP);
    expect(stackCharts([{ layout: unlabeled }, { layout: inner, via: 'n:s2' }]).charts[1]?.x).toBe(500 + STACK_GAP);
  });

  it('should lead from the side of the call that faces its inside to the facing side of the inside\'s start', () => {
    const stack = stackCharts([{ layout: root }, { layout: inner, via: 'n:s1' }]);
    const [link] = stack.links;
    const into = 664 + STACK_GAP + 24;

    expect(stack.links).toHaveLength(1);
    expect(link?.to).toBe(1);
    expect(link?.from).toEqual({ x: 24, y: 240, width: 300, height: 56 });
    expect(link === undefined ? undefined : [link.into.x, middleY(link.into)]).toEqual([into, 268]);
    expect(link?.d).toBe(`M324,268 C${(324 + into) / 2},268 ${(324 + into) / 2},268 ${into},268`);
  });

  it('should put each chart beside its own call, on no node of the charts before it, however deep the calls go', () => {
    const stack = stackCharts([{ layout: root }, { layout: inner, via: 'n:s2' }, { layout: innermost, via: 'n:s1' }]);
    const [outer, within, deepest] = stack.charts as [Rect, Rect, Rect];

    // Beside the second box of the chart before it (24 + 300 across that chart), level with it (220 + 28 down that chart).
    expect(deepest.x).toBe(within.x + 324 + STACK_GAP);
    expect(deepest.y + 48).toBe(within.y + 220 + 28);
    expect([...boxesAt(root, outer), ...boxesAt(inner, within)].some((item) => overlap(item, deepest))).toBe(false);
    expect(stack.height).toBe(deepest.y + 200);
    expect(stack.links.map((link) => link.to)).toEqual([1, 2]);
  });

  it('should stand past a node of an earlier chart that its rows reach, not only those of the chart that calls it', () => {
    // The root's widest row is its last: a chart two calls deep that reaches down to it stands past its exit.
    const tall = layout(700, 520, [box('start', 24, 24, 300, 48), box('n:s0', 24, 120), box('n:s1', 24, 380), box('x:n:s1|0', 384, 380, 1200)]);
    const shallow = layout(348, 110, [box('start', 24, 24, 300, 48)]);
    const stack = stackCharts([{ layout: tall }, { layout: shallow, via: 'n:s0' }, { layout: inner, via: 'start' }]);
    const [, within, deepest] = stack.charts as [Rect, Rect, Rect];

    expect(within).toEqual({ x: 324 + STACK_GAP, y: 100, width: 348, height: 110 });
    // Level with the start of the chart before it, and 300 tall: it reaches the root's last row (at 380), whose exit ends at 384 + 1200.
    expect(deepest).toEqual({ x: 1584 + STACK_GAP, y: 100, width: 360, height: 300 });
  });

  it('should put the inside below the node of the call in a flow from left to right, its start in line with it', () => {
    const wide = layout(900, 260, [box('start', 24, 80, 200, 48), box('n:s0', 300, 76, 300, 56), box('n:s1', 560, 76, 300, 56), box('x:n:s0|0', 300, 180, 280)]);
    const stack = stackCharts([{ layout: wide }, { layout: inner, via: 'n:s1' }], 'LR');
    const [, within] = stack.charts as [Rect, Rect];
    const [link] = stack.links;

    expect(within.x + 24 + 150).toBe(560 + 150);
    // Its columns (536 to 896) hold the exit below the first step, which ends at 180 + 56: it stands past that, not right below its call (76 + 56).
    expect(within.y).toBe(236 + STACK_GAP);
    expect(link === undefined ? undefined : [middleX(link.from), link.from.y + link.from.height, middleX(link.into), link.into.y]).toEqual([710, 132, 710, 236 + STACK_GAP + 24]);
  });

  it('should keep the inside on the canvas when its start would stand above it', () => {
    // The call is at the top of its chart: level with it, the inside would start above the canvas.
    const low = layout(400, 300, [box('start', 24, 200, 300, 48), box('n:s0', 24, 4)]);
    const stack = stackCharts([{ layout: low }, { layout: inner, via: 'n:s0' }]);
    const into = 324 + STACK_GAP + 24;

    expect(stack.charts[1]).toEqual({ x: 324 + STACK_GAP, y: 0, width: 360, height: 300 });
    // The link still joins the two, which are no longer level.
    expect(stack.links[0]?.d).toBe(`M324,32 C${(324 + into) / 2},32 ${(324 + into) / 2},48 ${into},48`);
  });

  it('should stand beside the region that shows the call when no box does, and lead from it', () => {
    const stack = stackCharts([{ layout: root }, { layout: inner, via: 'g:s9' }]);

    expect(stack.links[0]?.from).toEqual({ x: 12, y: 100, width: 676, height: 400 });
    expect(stack.charts[1]).toEqual({ x: 688 + STACK_GAP, y: 300 - 48, width: 360, height: 300 });
  });

  it('should place the inside beside the whole chart, from its top, without a link when the chart draws nothing for the call', () => {
    const stack = stackCharts([{ layout: root }, { layout: inner, via: 'n:gone' }, { layout: innermost }]);

    expect(stack.links).toEqual([]);
    expect(stack.charts.map((chart) => [chart.x, chart.y])).toEqual([[0, 0], [700 + STACK_GAP, 0], [700 + STACK_GAP + 360 + STACK_GAP, 0]]);
  });
});

describe('the frames of a stack', () => {
  it('should name the frames on the way down to a frame, the root first', () => {
    expect([framesTo(''), framesTo('s0b1s0'), framesTo('s0b1s0.s2.s0')]).toEqual([[''], ['', 's0b1s0'], ['', 's0b1s0', 's0b1s0.s2', 's0b1s0.s2.s0']]);
  });

  it('should name the call of a frame that leads to a frame below it, and none for a frame that is not below', () => {
    expect([callToward('', 's0b1s0.s2'), callToward('s0b1s0', 's0b1s0.s2.s0'), callToward('s0b1s0', 's0b1s0'), callToward('s0b1s0', 's0b1s01.s2'), callToward('s0b1s0', '')]).toEqual(['s0b1s0', 's2', undefined, undefined, undefined]);
  });
});

describe('unionOf', () => {
  it('should hold every rectangle given, and be nothing for none', () => {
    expect(unionOf([{ x: 10, y: 20, width: 30, height: 40 }, undefined, { x: 0, y: 50, width: 20, height: 40 }])).toEqual({ x: 0, y: 20, width: 40, height: 70 });
    expect(unionOf([undefined])).toBeUndefined();
  });
});
