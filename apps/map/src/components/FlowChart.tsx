import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { openingCamera, stageScale, type Rect, type Size } from '../lib/camera';
import type { Mark } from '../lib/changes';
import { callToward, stackCharts, unionOf } from '../lib/chartstack';
import { boxActions, boxOf, spokenLabel, type CardAction, type Diagram, type DiagramGroup, type DiagramNode } from '../lib/diagram';
import { GROUP_HEADER, layoutChart, NODE_INSET, rhombusPoints, wayAt, type Chart, type ChartLayout, type ChartNode, type ChartWay, type WayEdgeState, type WayNodeState } from '../lib/flowchart';
import { EDGE_LABEL_COLUMNS, textColumns, truncateColumns, type LayoutArrow, type LayoutBox, type LayoutDirection } from '../lib/graph';
import type { SceneTone } from '../lib/playback';
import { parentOf, withinFrame } from '../lib/trace';
import type { CardContent } from './DiagramCard';
import { DiagramViewport } from './DiagramViewport';
import { useDiagramCards } from './useDiagramCards';

/** The chart of one frame of the stack the stage draws (see FlowChart). */
export interface ChartFrame {
  /** The key of the frame (`` for the root): the key of the frame before it and the node of the call it is the inside of. */
  key: string;
  chart: Chart;
  /** The diagram the chart draws: what the card of a node says comes from its box. */
  diagram: Diagram;
  /** The way of the playback through the frame (chartWay): empty for a frame the request does not go through. */
  way: ChartWay;
  /** The name the frame is read by: the endpoint, or the function. */
  name: string;
  /** The badges of the boxes and regions the pull request changed, by their id. */
  marks?: ReadonlyMap<string, Mark> | undefined;
}

/** Where a playback is (see FlowChart). */
export interface ChartPlay {
  /** The frame the scene shown is in, by key: its chart, when the stage draws it, shows the scene's node and the token. */
  frame: string;
  /** The scene shown, by its index in the playback. */
  at: number;
  /** The node (or the region) of the chart the scene is at. */
  shape: string | undefined;
  /** The node the token comes from, when the playback just moved one scene forward: the scene before in this frame, or the start. */
  from: string | undefined;
  tone: SceneTone;
  /** How long the token takes at most to travel to the scene's node, and on to its exit, in milliseconds. */
  duration: number;
}

/** A node of a frame's tree, or the start of the frame (`node` null). */
export interface ChartPlace {
  frame: string;
  node: string | null;
}

export interface FlowChartProps {
  /**
   * The charts drawn, the root's first: each next one is the inside of a
   * call of the one before it, drawn beside it (lib/chartstack.ts). The
   * root's chart stays where it is while the playback goes into calls.
   */
  frames: readonly ChartFrame[];
  play: ChartPlay | undefined;
  /** What the chart opens on, and what it brings into view (with a key that changes each time it should). */
  openOn: ChartPlace | null;
  reveal: (ChartPlace & { key: number | string }) | null;
  label: string;
  /** A node on the way is clicked or tapped, or Enter or Space is pressed on it: go to the scene that reaches it (a node off the way stays where it is, its card pinned all the same). */
  onScene: (index: number) => void;
  /** The card's 中の流れを見る: look inside a function a box of a frame calls (`box.opens` names it). */
  onOpen: (frame: string, box: DiagramNode, keyboard: boolean) => void;
  /** The card's その場で開く or その場で畳む, on a step of a frame. */
  onToggleStep: (frame: string, step: string, keyboard: boolean) => void;
  /** The element of the bar above the stage the chart's tools (its direction, zoom and fit) go into, so the chart keeps their row's height; none draws them above the chart. */
  toolsIn?: Element | null | undefined;
}

/** How many layouts are kept (see layoutOf): the charts of a few endpoints and of the calls gone into, in both directions. */
const LAYOUTS_KEPT = 48;

/** The layouts of the charts drawn lately, by what the chart holds and its direction. */
const layouts = new Map<string, ChartLayout>();

/**
 * The layout of a chart in a direction (layoutChart), kept by what the chart
 * holds: the charts of the stack are built again whenever the trace changes
 * (a frame gone into, a side chosen), most of them the same as before, and
 * laying one out costs far more than comparing it. The root's chart is then
 * laid out once while the playback goes into its calls and comes back.
 */
function layoutOf(chart: Chart, direction: LayoutDirection): ChartLayout {
  const key = `${direction}:${JSON.stringify(chart)}`;
  const kept = layouts.get(key);
  if (kept !== undefined) {
    // The one read last is the last to go.
    layouts.delete(key);
    layouts.set(key, kept);
    return kept;
  }
  const placed = layoutChart(chart, direction);
  layouts.set(key, placed);
  if (layouts.size > LAYOUTS_KEPT) layouts.delete(layouts.keys().next().value as string);
  return placed;
}

/** Where a node stands for the playback: on the way of its frame (WayNodeState), or the node of the call the playback is inside. */
type NodeState = WayNodeState | 'inside';

/** A chart of the stack as it is drawn: its layout, where it stands on the canvas, and where the playback is in it. */
interface FrameView {
  frame: ChartFrame;
  index: number;
  placed: ChartLayout;
  /** Where the chart's layout is drawn on the canvas. */
  at: Rect;
  nodeById: Map<string, ChartNode>;
  boxById: Map<string, DiagramNode>;
  groupById: Map<string, DiagramGroup>;
  titleOf: Map<string, string>;
  /** The nodes and the regions as the layout places them, in the chart's own pixels. */
  rects: Map<string, Rect>;
  arrowOf: Map<number, LayoutArrow>;
  states: { nodes: Map<string, WayNodeState>; edges: Map<number, WayEdgeState> };
  /** The scene shown is in this frame. */
  here: boolean;
  /** The exit the scene shown ends this frame at. */
  exit: string | undefined;
  /** The node of the call the playback is inside, when the scene shown is in a frame below this one. */
  inside: string | undefined;
}

/** The id a shape of a frame's chart has in the drawing: the ids of the charts repeat from frame to frame. */
function shapeId(frame: string, id: string): string {
  return `${frame}>${id}`;
}

/** Whether the reader asked for less motion: the token then does not travel, the links do not flow, and the states change at once. */
function reducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** The straight line a token takes between two nodes no arrow joins: from the middle of the side of one that faces the other to the middle of the facing side of the other. */
function facing(from: Rect, to: Rect): string {
  const fromX = from.x + from.width / 2;
  const fromY = from.y + from.height / 2;
  const toX = to.x + to.width / 2;
  const toY = to.y + to.height / 2;
  if (Math.abs(toY - fromY) >= Math.abs(toX - fromX) * 0.25) {
    const down = toY >= fromY;
    return `M${fromX},${down ? from.y + from.height : from.y} L${toX},${down ? to.y : to.y + to.height}`;
  }
  const right = toX >= fromX;
  return `M${right ? from.x + from.width : from.x},${fromY} L${right ? to.x : to.x + to.width},${toY}`;
}

/** The width of a badge (11px text, two columns a wide character). */
function badgeWidth(mark: Mark): number {
  return Math.ceil(textColumns(mark.label) * 5.6) + 14;
}

/**
 * Squeeze the lines of text the font draws wider than their room (data-room,
 * in pixels) so they stay inside their node: the widths that cut them are an
 * estimate. A squeezed line keeps its words and its ellipsis.
 */
function fitLines(svg: SVGSVGElement): void {
  for (const line of svg.querySelectorAll<SVGTextContentElement>('[data-room]')) {
    line.removeAttribute('textLength');
    line.removeAttribute('lengthAdjust');
    const room = Number(line.dataset.room);
    if (line.getComputedTextLength() <= room) continue;
    line.setAttribute('textLength', String(room));
    line.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
}

/** The pause of the token on the node of a scene before it goes on to the scene's exit, in milliseconds. */
const EXIT_PAUSE = 400;

/** The token's travel along an arrow: the shortest hop, what any travel takes before its length, and the time a pixel adds, in milliseconds. */
const TRAVEL_MIN = 320;
const TRAVEL_BASE = 260;
const TRAVEL_PER_PIXEL = 4;

/** The words a node's state is read by. */
const STATE_WORDS: Record<NodeState, string> = { visited: 'このリクエストが通った', current: 'いまの場所', exit: 'この場面で終わる所', ahead: 'このリクエストがこの先で通る', inside: 'いまこの呼び出しの中にいる' };

/**
 * The stage of the flow view: the charts of the frames the playback is in
 * (lib/flowchart.ts), each drawn as a Mermaid flowchart reads, on one canvas
 * (lib/chartstack.ts), and a request played along them. The chart of the
 * endpoint stays where it is; the chart of a call the playback goes into
 * grows out of the node of the call, in a panel of its own right beside
 * that node, a link leading from the node to its start, so the reader sees
 * which call the playback is inside and where in the endpoint that call is. Every node and every arrow
 * is drawn; the colors keep the page's three: grey for what the request does
 * not take, the accent for its way, red for a failure and the arrows of an
 * error.
 *
 * - The arrows the request has taken flow (dashes moving along them, as
 *   Mermaid's animated links do), the one it travels now is thicker, and those
 *   of the way still ahead are dashed and still. The nodes it went through
 *   are lightly filled, the one it is at is filled and pulses, those ahead on
 *   its way are outlined. The node of a call the playback is inside is
 *   filled, and the link to its inside flows.
 * - A token travels the arrow into the scene's node, and on along the
 *   labeled arrow to the exit where the scene ends the frame, which lights up
 *   (the accent for an end, red for a failure).
 * - With less motion asked for, nothing flows or travels: the states change
 *   at once.
 *
 * Pressing a node on the way goes to its scene. The card of a node (on
 * hover, focus or tap, see useDiagramCards) says what its box says in the
 * side pane's diagram, and offers the same buttons: every node and every
 * region's title takes a press, so a tap pins the card and Tab goes into its
 * buttons whether the request takes the node or not.
 *
 * The canvas opens enlarged up to what its view's height allows (stageScale),
 * and stays steady when the stage is resized (the request panel shown or
 * hidden, the stage filling the screen) and when a chart comes or goes: the
 * reader's zoom and place stay, and the scene's node comes into view, with
 * the node of the call its frame was gone into from when both fit the view.
 */
export function FlowChart({ frames, play, openOn, reveal, label, onScene, onOpen, onToggleStep, toolsIn }: FlowChartProps) {
  const [direction, setDirection] = useState<LayoutDirection>('TB');
  const marker = useId();
  const svg = useRef<SVGSVGElement>(null);
  const firstLeg = useRef<SVGPathElement>(null);
  const secondLeg = useRef<SVGPathElement>(null);
  const token = useRef<SVGGElement>(null);
  const playFrame = play?.frame;
  const playAt = play?.at;
  // The charts on one canvas: each laid out on its own, the inside of a call beside the chart that calls it, level with the node of the call.
  const { stack, views } = useMemo(() => {
    const placed = frames.map((frame) => layoutOf(frame.chart, direction));
    const vias = frames.map((frame, index) => {
      const before = frames[index - 1];
      const call = parentOf(frame.key);
      return before === undefined || call === undefined || call.frame !== before.key ? undefined : boxOf(before.diagram, call.node)?.id;
    });
    const stacked = stackCharts(placed.map((layout, index) => ({ layout, via: vias[index] })), direction);
    const drawn = frames.map((frame, index): FrameView => {
      const layout = placed[index] as ChartLayout;
      const here = playFrame === frame.key;
      const toward = playFrame === undefined || here ? undefined : callToward(frame.key, playFrame);
      return {
        frame,
        index,
        placed: layout,
        at: stacked.charts[index] as Rect,
        nodeById: new Map(frame.chart.nodes.map((node) => [node.id, node])),
        boxById: new Map(frame.diagram.nodes.map((box) => [box.id, box])),
        groupById: new Map(frame.diagram.groups.map((group) => [group.id, group])),
        titleOf: new Map(frame.chart.groups.map((group) => [group.id, group.title])),
        rects: new Map<string, Rect>([...layout.boxes.map((box) => [box.id, box] as const), ...layout.groups.map((group) => [group.id, group] as const)]),
        arrowOf: new Map(layout.arrows.map((arrow) => [arrow.index, arrow])),
        states: playAt === undefined ? { nodes: new Map(), edges: new Map() } : wayAt(frame.way, playAt),
        here,
        exit: here && playAt !== undefined ? frame.way.exits.get(playAt) : undefined,
        inside: toward === undefined ? undefined : boxOf(frame.diagram, toward)?.id,
      };
    });
    return { stack: stacked, views: drawn };
  }, [frames, direction, playFrame, playAt]);
  const viewByKey = useMemo(() => new Map(views.map((view) => [view.frame.key, view])), [views]);
  const hereView = views.find((view) => view.here);
  const reduced = reducedMotion();

  /** The view and the chart's own id a shape of the drawing is. */
  const find = (id: string): { view: FrameView; id: string } | undefined => {
    const cut = id.indexOf('>');
    const view = cut === -1 ? undefined : viewByKey.get(id.slice(0, cut));
    return view === undefined ? undefined : { view, id: id.slice(cut + 1) };
  };

  // The legs the token travels, in the chart of the scene's frame: the arrow into the scene's node (a straight line where no arrow joins the two), then the arrow to its exit.
  const legs = useMemo(() => {
    if (play === undefined || play.shape === undefined || hereView === undefined) return { first: undefined, second: undefined };
    const shape = play.shape;
    const { chart } = hereView.frame;
    let first: string | undefined;
    if (play.from !== undefined && play.from !== shape && !hereView.groupById.has(shape)) {
      const index = chart.edges.findIndex((edge) => edge.from === play.from && edge.to === shape && edge.exit !== true);
      const arrow = index === -1 ? undefined : hereView.arrowOf.get(index);
      const from = hereView.rects.get(play.from);
      const to = hereView.rects.get(shape);
      first = arrow?.d ?? (from === undefined || to === undefined ? undefined : facing(from, to));
    }
    const { exit } = hereView;
    const out = exit === undefined ? -1 : chart.edges.findIndex((edge) => edge.from === shape && edge.to === exit);
    return { first, second: out === -1 ? undefined : hereView.arrowOf.get(out)?.d };
  }, [play?.shape, play?.from, hereView]);

  // Move the token along its legs; the node it reaches and the exit after it light up when it arrives (styles.css waits --arrive and --exit-arrive).
  const playKey = play === undefined ? undefined : `${play.frame}|${play.at}|${play.from ?? ''}`;
  const playDuration = play?.duration ?? 0;
  useLayoutEffect(() => {
    const element = svg.current;
    const dot = token.current;
    const one = firstLeg.current;
    const two = secondLeg.current;
    if (element === null || dot === null || one === null || two === null) return undefined;
    const firstLength = legs.first === undefined ? 0 : one.getTotalLength();
    const secondLength = legs.second === undefined ? 0 : two.getTotalLength();
    if (reducedMotion() || (firstLength === 0 && secondLength === 0)) {
      dot.style.opacity = '0';
      element.style.setProperty('--arrive', '0ms');
      element.style.setProperty('--exit-arrive', '0ms');
      return undefined;
    }
    // A short hop takes a moment the eye can follow, a long arrow longer, and none more than its share of the scene (about 4 ms a pixel: 2.4 was too quick to follow).
    const spanOf = (pixels: number, share: number) => (pixels === 0 ? 0 : Math.max(TRAVEL_MIN, Math.min(playDuration * share, TRAVEL_BASE + pixels * TRAVEL_PER_PIXEL)));
    const firstSpan = spanOf(firstLength, secondLength === 0 ? 1 : 0.5);
    const pause = firstLength === 0 || secondLength === 0 ? 0 : EXIT_PAUSE;
    const secondSpan = spanOf(secondLength, firstLength === 0 ? 1 : 0.4);
    element.style.setProperty('--arrive', `${Math.round(firstSpan)}ms`);
    element.style.setProperty('--exit-arrive', `${Math.round(firstSpan + pause + secondSpan)}ms`);
    const started = performance.now();
    let frame = 0;
    dot.style.opacity = '1';
    const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
    const tick = (now: number) => {
      // A frame's time can come before the time the travel started: it counts as its start.
      const elapsed = Math.max(0, now - started);
      let point: DOMPoint;
      if (firstLength > 0 && elapsed < firstSpan) point = one.getPointAtLength(firstLength * ease(elapsed / firstSpan));
      else if (secondLength === 0) point = one.getPointAtLength(firstLength);
      else if (elapsed < firstSpan + pause) point = firstLength === 0 ? two.getPointAtLength(0) : one.getPointAtLength(firstLength);
      else point = two.getPointAtLength(secondLength * ease(Math.min(1, (elapsed - firstSpan - pause) / secondSpan)));
      dot.setAttribute('transform', `translate(${point.x},${point.y})`);
      if (elapsed < firstSpan + pause + secondSpan) frame = requestAnimationFrame(tick);
      else dot.style.opacity = '0';
    };
    tick(started);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playKey, legs, playDuration]);

  // Fit the lines once they are drawn, and again once the page's font has loaded.
  useLayoutEffect(() => {
    const element = svg.current;
    if (element === null) return undefined;
    fitLines(element);
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) fitLines(element);
    });
    return () => {
      live = false;
    };
  }, [views]);

  /** The scene a press on a node goes to: the first that reaches it (the start: the first scene of the frame; an exit: the scene that ends there). */
  const sceneOf = (view: FrameView, id: string): number | undefined => view.frame.way.nodes.get(id)?.[0];
  /** Where a node or a region of a chart stands for the playback: on the way of its frame, or the node of the call the playback is inside. */
  const stateOf = (view: FrameView, id: string): NodeState | undefined => (view.inside === id ? 'inside' : view.states.nodes.get(id));
  /** What the card of a node offers: the buttons of its box, or for an exit those of its row. */
  const actionsOf = (view: FrameView, id: string): CardAction[] => {
    const node = view.nodeById.get(id);
    const shape = view.boxById.get(node?.of ?? id) ?? view.groupById.get(node?.of ?? id);
    if (shape === undefined) return [];
    if (node?.row === undefined) return boxActions(shape);
    return boxActions(shape).flatMap((action) => (action.row === node.row ? [action.kind === 'open' ? { kind: 'open' as const, node: action.node, fn: action.fn, name: action.name } : { kind: 'toggle' as const, step: action.step, open: action.open }] : []));
  };
  /** Do what a button of a card says (see FlowDiagram): open or fold a step, pinned to the step's node, or look inside a call. */
  const act = (shape: string, action: CardAction, keyboard: boolean, at: { x: number; y: number }) => {
    const found = find(shape);
    if (found === undefined) return;
    const { view, id } = found;
    if (action.kind === 'toggle') {
      onToggleStep(view.frame.key, action.step, keyboard);
      cards.pin(shapeId(view.frame.key, `n:${action.step}`), at);
      return;
    }
    const node = view.nodeById.get(id);
    const box = view.boxById.get(node?.of ?? id);
    cards.close();
    if (box !== undefined) onOpen(view.frame.key, { ...box, opens: { node: action.node, fn: action.fn } }, keyboard);
  };
  /** What the card of a node or of the title of a region says: what its box says in full, and whether this request takes it. */
  const contentOf = (shape: string): CardContent | undefined => {
    const found = find(shape);
    if (found === undefined) return undefined;
    const { view, id } = found;
    const { chart, way, marks } = view.frame;
    const mark = marks?.get(id);
    const node = view.nodeById.get(id);
    const off = !way.nodes.has(id);
    if (node !== undefined && node.row !== undefined) {
      // How the box leaves for it (the label of its arrow) and what it returns or throws there.
      const leaves = chart.edges.find((edge) => edge.to === id)?.label;
      // A return or a throw the request reached says its value as the result, and the way it leaves in words.
      const said = node.result === true ? (node.words ?? node.title) : (node.detailFull ?? node.title);
      return {
        name: node.title,
        code: node.exitCode ?? '',
        text: leaves === undefined ? said : `${leaves} → ${said}`,
        ...(node.result === true && node.detailFull !== undefined ? { result: node.detailFull } : {}),
        tag: node.shape === 'failure' ? '失敗' : '終わり',
        rows: [],
        off,
        actions: actionsOf(view, id),
        beside: true,
      };
    }
    const box = view.boxById.get(id);
    if (box !== undefined) {
      const tag = box.node === undefined ? undefined : box.tone === 'end' ? '終わり' : box.tone === 'error' ? '失敗' : undefined;
      const result = node?.result === true ? node.detailFull : undefined;
      const facts = node?.detailFull !== undefined && node.detailCode !== true ? node.detailFull : undefined;
      const text = [box.text, facts].filter((part): part is string => part !== undefined && part !== '').join(' · ');
      return {
        name: node?.title ?? box.title,
        code: box.code,
        ...(text === '' ? {} : { text }),
        ...(result === undefined ? {} : { result }),
        ...(tag === undefined ? {} : { tag }),
        rows: box.rows.map((row, index) => ({ full: row.full, tone: row.tone, on: way.nodes.has(`x:${id}|${index}`) })),
        ...(mark === undefined ? {} : { mark }),
        off: box.node !== undefined && off,
        actions: actionsOf(view, id),
        beside: true,
      };
    }
    const group = view.groupById.get(id);
    if (group === undefined) return undefined;
    return {
      name: view.titleOf.get(id) ?? group.title,
      code: group.code,
      text: view.titleOf.get(id) ?? group.title,
      rows: group.rows.length > 0 ? group.rows.map((row, index) => ({ full: row.full, tone: row.tone, on: way.nodes.has(`x:${id}|${index}`) })) : [{ full: group.outcome, tone: 'error', on: !off }],
      ...(mark === undefined ? {} : { mark }),
      off,
      actions: boxActions(group),
      beside: true,
    };
  };
  const cards = useDiagramCards({
    // One drawing whatever charts it holds: a card stays with its shape while charts come and go beside it.
    frame: 'stack',
    svg,
    exists: (shape) => {
      const found = find(shape);
      return found !== undefined && (found.view.nodeById.has(found.id) || found.view.groupById.has(found.id));
    },
    contentOf,
    onAction: act,
  });

  /** A rectangle of a chart, on the canvas. */
  const onCanvas = (view: FrameView, rect: Rect): Rect => ({ x: rect.x + view.at.x, y: rect.y + view.at.y, width: rect.width, height: rect.height });
  /**
   * What the canvas shows of a node of a frame's tree (the start of the
   * frame for none): the node of the chart that shows it, with the exit the
   * scene ends at beside it; for a region (a catch that takes a failure),
   * the exit alone, where the request goes.
   */
  const shownOf = (place: ChartPlace | null): { view: FrameView; rect: Rect } | undefined => {
    const view = place === null ? undefined : viewByKey.get(place.frame);
    if (place === null || view === undefined) return undefined;
    const local = ((): Rect | undefined => {
      if (place.node === null) return view.rects.get('start');
      const shape = boxOf(view.frame.diagram, place.node);
      const box = shape === undefined ? undefined : view.rects.get(shape.id);
      const end = view.exit === undefined ? undefined : view.rects.get(view.exit);
      if (end !== undefined && shape !== undefined && view.groupById.has(shape.id)) return end;
      if (box === undefined || end === undefined) return box;
      return unionOf([box, end]);
    })();
    return local === undefined ? undefined : { view, rect: onCanvas(view, local) };
  };
  const [rootView] = views;
  const rootStart = rootView?.rects.get('start');
  const anchor = shownOf(openOn)?.rect ?? (rootView === undefined || rootStart === undefined ? undefined : onCanvas(rootView, rootStart));
  const revealed = reveal === null ? undefined : shownOf(reveal);
  // What the node brought into view is read with: the node of the call its frame was gone into from, and the start of the frame the scene is about to go into.
  const around =
    revealed === undefined
      ? undefined
      : unionOf([revealed.rect, stack.links.find((link) => link.to === revealed.view.index)?.from, stack.links.find((link) => link.to === revealed.view.index + 1)?.into]);

  /** The classes of a node or a region by where it stands on the way, and whether the token is on its way to it. */
  const stateClass = (view: FrameView, id: string): string => {
    const state = stateOf(view, id);
    if (state === undefined) return ' off';
    if (state === 'inside') return ' on inside';
    const arriving = view.here && ((state === 'current' && legs.first !== undefined) || (state === 'exit' && (legs.first !== undefined || legs.second !== undefined)));
    return ` on ${state}${arriving && !reduced ? ' arriving' : ''}${state === 'current' && play !== undefined ? ` tone-${play.tone}` : ''}`;
  };
  /** The words a node is read by: its words, its detail, where it stands on the way, and what pressing it does. */
  const spoken = (view: FrameView, node: ChartNode): string => {
    const state = stateOf(view, node.id);
    return spokenLabel(
      [
        node.title,
        node.words ?? '',
        node.detailFull === undefined ? '' : node.result === true ? `結果 ${node.detailFull}` : node.detailFull,
        view.frame.marks?.get(node.id)?.title ?? '',
        state === undefined ? 'このリクエストは通らない' : STATE_WORDS[state],
        sceneOf(view, node.id) !== undefined ? '押すとその場面へ移る' : '',
        actionsOf(view, node.id).length > 0 ? 'Tab でカードのボタンへ' : '',
      ].filter((line) => line !== ''),
    );
  };

  /** The shape of a node: a stadium, a rounded rectangle, a rhombus, a red rounded node; and its lines. */
  const nodeShape = (view: FrameView, box: LayoutBox): ReactNode => {
    const node = view.nodeById.get(box.id);
    if (node === undefined) return null;
    const shape = shapeId(view.frame.key, node.id);
    const scene = sceneOf(view, node.id);
    const mark = view.frame.marks?.get(node.id);
    const middle = box.y + box.height / 2;
    const centerX = box.x + box.width / 2;
    const round = node.shape === 'start' || node.shape === 'end' ? box.height / 2 : node.shape === 'failure' ? 10 : 8;
    const centered = node.shape !== 'process';
    const textX = centered ? centerX : box.x + NODE_INSET;
    const anchorText = centered ? 'middle' : 'start';
    const room = node.shape === 'decision' ? undefined : box.width - (centered ? 2 * 20 : 2 * NODE_INSET);
    const titleLines = node.lines;
    // The lines stand around the middle: the title (one line, two for a rhombus), then the detail.
    const rows = titleLines.length + (node.detail === undefined ? 0 : 1);
    const lineHeight = node.shape === 'decision' ? 16 : 17;
    const firstY = middle - ((rows - 1) * lineHeight) / 2;
    return (
      <g
        key={node.id}
        className={`chart-node shape-${node.shape}${stateClass(view, node.id)}${scene !== undefined ? ' clickable' : ''}`}
        data-box={shape}
        tabIndex={0}
        role="button"
        aria-label={spoken(view, node)}
        aria-describedby={cards.shown === shape ? cards.cardId : undefined}
        {...cards.handlersOf(shape, () => {
          if (scene !== undefined) onScene(scene);
        })}
      >
        {node.shape === 'decision' ? (
          <>
            <polygon className="pulse" points={rhombusPoints(box)} />
            <polygon className="frame" points={rhombusPoints(box)} />
          </>
        ) : (
          <>
            <rect className="pulse" x={box.x} y={box.y} width={box.width} height={box.height} rx={round} />
            <rect className="frame" x={box.x} y={box.y} width={box.width} height={box.height} rx={round} />
          </>
        )}
        {titleLines.map((line, index) => (
          <text key={index} className={`title${node.code ? ' code' : ''}`} x={textX} y={firstY + index * lineHeight} textAnchor={anchorText} dominantBaseline="central" {...(room === undefined ? {} : { 'data-room': room })}>
            {line}
          </text>
        ))}
        {node.detail !== undefined ? (
          <text className={`detail${node.detailCode === true ? ' code' : ''}${node.result === true ? ' result' : ''}`} x={textX} y={firstY + titleLines.length * lineHeight} textAnchor={anchorText} dominantBaseline="central" {...(room === undefined ? {} : { 'data-room': room })}>
            {node.detail}
          </text>
        ) : null}
        {mark !== undefined ? (
          <g className={`box-badge badge-${mark.kind}`}>
            <rect x={box.x + box.width - badgeWidth(mark) - 10} y={box.y - 8.5} width={badgeWidth(mark)} height={17} rx={8.5} />
            <text x={box.x + box.width - 10 - badgeWidth(mark) / 2} y={box.y} textAnchor="middle" dominantBaseline="central">
              {mark.label}
            </text>
          </g>
        ) : null}
      </g>
    );
  };

  /** What is drawn under the nodes of a chart: its regions, its arrows and their labels. */
  const under = (view: FrameView): ReactNode => {
    const { frame, placed } = view;
    return (
      <g className="chart-frame chart-frame-under" transform={`translate(${view.at.x},${view.at.y})`}>
        {placed.groups.map((rect) => {
          const group = view.groupById.get(rect.id);
          const shape = shapeId(frame.key, rect.id);
          const title = view.titleOf.get(rect.id) ?? '';
          const mark = frame.marks?.get(rect.id);
          return (
            <g key={rect.id} className={`chart-group${stateClass(view, rect.id)}`}>
              <rect className="area" x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={6} />
              {group !== undefined ? (
                <g
                  className="group-title"
                  data-box={shape}
                  tabIndex={0}
                  role="button"
                  aria-label={spokenLabel([`${title}（try）`, group.rows[0]?.full ?? group.outcome, mark?.title ?? ''].filter((line) => line !== ''))}
                  aria-describedby={cards.shown === shape ? cards.cardId : undefined}
                  {...cards.handlersOf(shape, () => {
                    const at = sceneOf(view, rect.id);
                    if (at !== undefined) onScene(at);
                  })}
                >
                  <rect className="hit" x={rect.x} y={rect.y} width={rect.width} height={GROUP_HEADER - 4} rx={6} />
                  <text className="group-text" x={rect.x + 12} y={rect.y + GROUP_HEADER / 2 - 1} dominantBaseline="central" data-room={rect.width - 24 - (mark === undefined ? 0 : badgeWidth(mark) + 8)}>
                    {title}
                  </text>
                  {mark !== undefined ? (
                    <g className={`box-badge badge-${mark.kind}`}>
                      <rect x={rect.x + rect.width - badgeWidth(mark) - 10} y={rect.y + GROUP_HEADER / 2 - 9.5} width={badgeWidth(mark)} height={17} rx={8.5} />
                      <text x={rect.x + rect.width - 10 - badgeWidth(mark) / 2} y={rect.y + GROUP_HEADER / 2 - 1} textAnchor="middle" dominantBaseline="central">
                        {mark.label}
                      </text>
                    </g>
                  ) : null}
                </g>
              ) : null}
            </g>
          );
        })}
        {placed.arrows.map((arrow) => {
          const state = view.states.edges.get(arrow.index);
          const head = arrow.kind === 'error' ? 'error' : state === undefined ? 'off' : 'on';
          return (
            <g key={arrow.index} className={`link kind-${arrow.kind} ${state ?? 'off'}`}>
              <path d={arrow.d} markerEnd={`url(#${marker}-${head})`} />
            </g>
          );
        })}
        {/* The labels stand above every arrow, in small boxes, so no arrow crosses one. */}
        {placed.arrows.map((arrow) =>
          arrow.label === undefined ? null : (
            <g key={arrow.index} className={`link-label kind-${arrow.kind} ${view.states.edges.get(arrow.index) ?? 'off'}`}>
              <rect x={arrow.label.x - arrow.label.width / 2} y={arrow.label.y - arrow.label.height / 2 + 2} width={arrow.label.width} height={arrow.label.height - 4} rx={4} />
              <text x={arrow.label.x} y={arrow.label.y} textAnchor="middle" dominantBaseline="central" data-room={arrow.label.width - 6}>
                {truncateColumns(arrow.label.text, EDGE_LABEL_COLUMNS)}
                <title>{arrow.label.text}</title>
              </text>
            </g>
          ),
        )}
      </g>
    );
  };

  /** How the request stands to the inside of a call a chart of the stack is: it is in there now, it goes in later on its way, or it does not go in. */
  const insideState = (view: FrameView): 'in' | 'ahead' | 'off' => {
    if (view.frame.way.nodes.size === 0) return 'off';
    return playFrame !== undefined && withinFrame(playFrame, view.frame.key) ? 'in' : 'ahead';
  };

  const style = { '--arrive': '0ms', '--exit-arrive': '0ms' } as CSSProperties;
  const exitShape = hereView?.exit === undefined ? undefined : hereView.nodeById.get(hereView.exit)?.shape;
  return (
    <DiagramViewport
      key={direction}
      width={stack.width}
      height={stack.height}
      opening={(view: Size) => openingCamera(view, stack, anchor, stageScale(view))}
      reveal={reveal === null ? null : { box: revealed?.rect, around, key: reveal.key }}
      overlay={cards.overlay}
      onMove={cards.close}
      onView={cards.follow}
      toolsIn={toolsIn}
      steady
      controls={
        <div className="seg" role="group" aria-label="フローの向き">
          <button type="button" aria-pressed={direction === 'TB'} aria-label="縦方向" title="縦方向" onClick={() => setDirection('TB')}>↓ 縦</button>
          <button type="button" aria-pressed={direction === 'LR'} aria-label="横方向" title="横方向" onClick={() => setDirection('LR')}>→ 横</button>
        </div>
      }
    >
      <svg ref={svg} className={`diagram chart${reduced ? ' still' : ''}`} style={style} viewBox={`0 0 ${stack.width} ${stack.height}`} width={stack.width} height={stack.height} role="group" aria-label={label}>
        <defs>
          {(['off', 'on', 'error'] as const).map((tone) => (
            <marker key={tone} id={`${marker}-${tone}`} viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className={`head ${tone}`} />
            </marker>
          ))}
        </defs>
        {/* Each chart in turn: the panel of the inside of a call, which may stand on a region of the charts before it, then what is under its nodes. The chart of the root stands on the canvas itself. */}
        {views.map((view) => (
          <Fragment key={view.frame.key}>
            {view.index === 0 ? null : <rect className={`chart-panel ${insideState(view)}`} x={view.at.x} y={view.at.y} width={view.at.width} height={view.at.height} rx={14} />}
            {under(view)}
          </Fragment>
        ))}
        {/* The link from the node of a call to the start of its inside, above the panels and under the nodes: it may pass behind the exits beside the call. */}
        {stack.links.map((link) => {
          const into = views[link.to];
          const state = into === undefined ? 'off' : insideState(into);
          return (
            <g key={link.to} className={`frame-link ${state}`} aria-hidden="true">
              <path className="band" d={link.d} />
              <path className="line" d={link.d} markerEnd={`url(#${marker}-${state === 'off' ? 'off' : 'on'})`} />
            </g>
          );
        })}
        {views.map((view) => (
          <g
            key={view.frame.key}
            className="chart-frame"
            data-frame={view.frame.key}
            transform={`translate(${view.at.x},${view.at.y})`}
            {...(view.index === 0 ? {} : { role: 'group', 'aria-label': `${view.frame.name} の中の流れ` })}
          >
            {view.placed.boxes.map((box) => nodeShape(view, box))}
            {view.here && play !== undefined ? (
              <g className={`travel play-${play.tone}`} aria-hidden="true">
                <path ref={firstLeg} className="leg" d={legs.first ?? 'M0,0'} />
                <path ref={secondLeg} className="leg" d={legs.second ?? 'M0,0'} />
                <g ref={token} className={`token${exitShape === 'failure' ? ' to-failure' : ''}`}>
                  <circle className="token-glow" r={11} />
                  <circle className="token-dot" r={5.5} />
                </g>
              </g>
            ) : null}
          </g>
        ))}
      </svg>
    </DiagramViewport>
  );
}
