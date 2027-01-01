/**
 * The charts of the frames a playback is in, on one canvas: the chart of the
 * root stays where it is, and the chart of each frame gone into grows out of
 * the node of its call, beside that node and level with it, a link leading
 * from the node to its start. Going into a call then adds a chart right
 * beside the node the reader was looking at, where swapping the whole stage
 * for the callee's chart lost the endpoint and where in it the call is.
 * Nothing here touches the DOM.
 *
 * - In a flow from top to bottom the inside of a call goes to the right of
 *   the node of the call, its start level with that node; in a flow from
 *   left to right it goes below, its start in line with that node.
 * - It stands as near the node as it can without covering anything a chart
 *   before it draws in the rows it spans (the columns, in a flow from left
 *   to right): a node, an exit beside a node, an arrow or its label. It may
 *   stand on a region of those charts (the background of a try) and on
 *   their empty room: an endpoint's chart is as wide as its widest row, and
 *   an inside placed past the whole chart was too far from its call for a
 *   laptop's view to hold both.
 * - Each chart keeps its own layout (flowchart.ts layoutChart), moved as a
 *   whole, so what that layout promises (no node on another, no arrow
 *   through a node) holds inside every chart of the stack.
 * - The link runs from the side of the call's node that faces the inside to
 *   the facing side of the inside's start. It may pass behind the exits
 *   that stand beside the call's node: it is drawn under the nodes.
 */
import type { Rect } from './camera';
import type { ChartLayout } from './flowchart';
import type { LayoutDirection } from './graph';

/** The room between what a chart draws and the chart of the inside of one of its calls. */
export const STACK_GAP = 48;

/** A chart to place (see stackCharts). */
export interface StackInput {
  layout: ChartLayout;
  /** The node or the region of the chart before it whose call this chart is the inside of; none for the first, and when the chart before draws nothing for the call. */
  via?: string | undefined;
}

/** A chart of the stack: where its layout's top-left corner is on the canvas, and its size. */
export type StackedChart = Rect;

/** The link from the node of a call to the start of the chart of its inside. */
export interface StackLink {
  /** The chart it leads into, by its index in the stack. */
  to: number;
  /** The node of the call and the start it leads to, on the canvas. */
  from: Rect;
  into: Rect;
  /** Its route, as an SVG path: out of the side of `from` that faces the inside, into the facing side of `into`. */
  d: string;
}

/** The charts of a stack placed on one canvas (see stackCharts). */
export interface ChartStack {
  width: number;
  height: number;
  charts: StackedChart[];
  links: StackLink[];
}

/** The box or the region of a layout, by id. */
function rectOf(layout: ChartLayout, id: string | undefined): Rect | undefined {
  if (id === undefined) return undefined;
  return layout.boxes.find((box) => box.id === id) ?? layout.groups.find((group) => group.id === id);
}

/** A rectangle of a chart, on the canvas. */
function moved(rect: Rect, by: { x: number; y: number }): Rect {
  return { x: rect.x + by.x, y: rect.y + by.y, width: rect.width, height: rect.height };
}

/** The smallest rectangle that holds every one given; undefined for none. */
export function unionOf(rects: ReadonlyArray<Rect | undefined>): Rect | undefined {
  const given = rects.filter((rect): rect is Rect => rect !== undefined);
  const [first] = given;
  if (first === undefined) return undefined;
  const x = Math.min(...given.map((rect) => rect.x));
  const y = Math.min(...given.map((rect) => rect.y));
  return { x, y, width: Math.max(...given.map((rect) => rect.x + rect.width)) - x, height: Math.max(...given.map((rect) => rect.y + rect.height)) - y };
}

/** What a chart draws that no chart of an inside may cover, on the canvas: its nodes, the segments of its arrows and their labels. Its regions are backgrounds. */
function solidsOf(layout: ChartLayout, at: { x: number; y: number }): Rect[] {
  const solids = layout.boxes.map((box) => moved(box, at));
  for (const arrow of layout.arrows) {
    arrow.points.forEach((point, index) => {
      const before = arrow.points[index - 1];
      if (before === undefined) return;
      solids.push(moved({ x: Math.min(before.x, point.x), y: Math.min(before.y, point.y), width: Math.abs(point.x - before.x), height: Math.abs(point.y - before.y) }, at));
    });
    const { label } = arrow;
    if (label !== undefined) solids.push(moved({ x: label.x - label.width / 2, y: label.y - label.height / 2, width: label.width, height: label.height }, at));
  }
  return solids;
}

/**
 * Place the charts of a stack (see the module comment): the first at the
 * canvas's corner, each next one beside the node of the call it is the
 * inside of, across the flow, its start level with that node, past
 * everything the charts before it draw in the rows it spans, never above or
 * left of the canvas. Where the chart before draws nothing for the call, it
 * goes beside that whole chart, from its top.
 */
export function stackCharts(inputs: readonly StackInput[], direction: LayoutDirection = 'TB'): ChartStack {
  const charts: StackedChart[] = [];
  const links: StackLink[] = [];
  const solids: Rect[] = [];
  inputs.forEach((input, index) => {
    const before = charts[index - 1];
    const caller = inputs[index - 1];
    const { width, height } = input.layout;
    if (before === undefined || caller === undefined) {
      charts.push({ x: 0, y: 0, width, height });
      solids.push(...solidsOf(input.layout, { x: 0, y: 0 }));
      return;
    }
    const via = rectOf(caller.layout, input.via);
    const start = rectOf(input.layout, 'start');
    const from = via === undefined ? undefined : moved(via, before);
    // What the chart stands beside: the node of the call, else the whole chart before it.
    const beside = from ?? before;
    const at = { x: 0, y: 0 };
    if (direction === 'TB') {
      at.y = Math.max(0, from === undefined ? before.y : start === undefined ? from.y : from.y + from.height / 2 - (start.y + start.height / 2));
      const inRows = solids.filter((solid) => solid.y < at.y + height && solid.y + solid.height > at.y);
      at.x = Math.max(beside.x + beside.width, ...inRows.map((solid) => solid.x + solid.width)) + STACK_GAP;
    } else {
      at.x = Math.max(0, from === undefined ? before.x : start === undefined ? from.x : from.x + from.width / 2 - (start.x + start.width / 2));
      const inColumns = solids.filter((solid) => solid.x < at.x + width && solid.x + solid.width > at.x);
      at.y = Math.max(beside.y + beside.height, ...inColumns.map((solid) => solid.y + solid.height)) + STACK_GAP;
    }
    charts.push({ ...at, width, height });
    solids.push(...solidsOf(input.layout, at));
    if (from === undefined || start === undefined) return;
    const into = moved(start, at);
    if (direction === 'TB') {
      const x1 = from.x + from.width;
      const y1 = from.y + from.height / 2;
      const x2 = into.x;
      const y2 = into.y + into.height / 2;
      const middle = (x1 + x2) / 2;
      links.push({ to: index, from, into, d: `M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2}` });
      return;
    }
    const x1 = from.x + from.width / 2;
    const y1 = from.y + from.height;
    const x2 = into.x + into.width / 2;
    const y2 = into.y;
    const middle = (y1 + y2) / 2;
    links.push({ to: index, from, into, d: `M${x1},${y1} C${x1},${middle} ${x2},${middle} ${x2},${y2}` });
  });
  return { width: Math.max(0, ...charts.map((chart) => chart.x + chart.width)), height: Math.max(0, ...charts.map((chart) => chart.y + chart.height)), charts, links };
}

/** The node of a frame whose call leads to a frame below it (the next call on the way down); undefined when the other frame is not below it. */
export function callToward(frame: string, below: string): string | undefined {
  if (below === frame || (frame !== '' && !below.startsWith(`${frame}.`))) return undefined;
  const rest = frame === '' ? below : below.slice(frame.length + 1);
  return rest.split('.')[0];
}

/** The keys of the frames on the way down to a frame, the root first and the frame last. */
export function framesTo(key: string): string[] {
  if (key === '') return [''];
  const parts = key.split('.');
  return ['', ...parts.map((_, index) => parts.slice(0, index + 1).join('.'))];
}
