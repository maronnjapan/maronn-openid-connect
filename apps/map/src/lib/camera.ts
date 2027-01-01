/**
 * Where the diagram's view looks: the scale and position a diagram opens at,
 * the pan that brings a box into view, how a stage's diagram stays put when
 * its view is resized, and where the card of a box goes on the screen. Box titles are drawn at 12.5px, so
 * a diagram never opens at a scale where they read under 11px; a layout too
 * wide for its view at that scale is panned sideways instead of shrunk. A
 * camera is the transform DiagramViewport hands to react-zoom-pan-pinch.
 * Nothing here touches the DOM.
 */

/** A width and a height in pixels: a view's on screen, or a layout's before it is scaled. */
export interface Size {
  width: number;
  height: number;
}

/** A box of a layout, such as a LayoutBox: its top-left corner and its size, in layout pixels. */
export interface Rect extends Size {
  x: number;
  y: number;
}

/**
 * How a layout sits in its view: where the layout's top-left corner is drawn,
 * in pixels from the view's top-left corner, and the zoom. A layout point
 * (px, py) is drawn at (x + px × scale, y + py × scale). These are
 * react-zoom-pan-pinch's positionX, positionY and scale.
 */
export interface Camera {
  x: number;
  y: number;
  scale: number;
}

/** The smallest scale a diagram opens at: box titles, drawn at 12.5px, read 11px. */
export const LEGIBLE_SCALE = 11 / 12.5;

/** The largest scale a diagram opens at when it is the stage of the page (the flow view): a narrow layout fills more of a wide area, its titles still short of a heading. */
export const STAGE_SCALE = 1.4;

/** The height of a layout a stage keeps in view when it enlarges a narrow one, in layout pixels: some five steps of an endpoint's chart. */
export const STAGE_HEIGHT = 500;

/**
 * The largest scale a stage opens at for the size of its view: STAGE_SCALE
 * where the view is tall enough to show STAGE_HEIGHT of the layout at that
 * scale, less where it is shorter, and never under 100%. A narrow layout
 * enlarged to the width of a short view (a laptop's) would show fewer of
 * its steps: there it opens at 100% at most.
 */
export function stageScale(view: Size): number {
  return Math.min(STAGE_SCALE, Math.max(1, view.height / STAGE_HEIGHT));
}

/** The room kept between the view's edges and the layout's, in screen pixels. */
const MARGIN = 12;

/** The room kept between a box that stands at an edge of the view (see revealCamera) and that edge, in screen pixels: the border of the panel it is in shows. */
const EDGE = 2 * MARGIN;

/** Whether a span of the screen, from `start` and `length` long, lies wholly between 0 and `limit`. */
function within(start: number, length: number, limit: number): boolean {
  return start >= 0 && start + length <= limit;
}

/** The camera's y that puts the top of a box one third of the way down the view. */
function thirdDown(view: Size, box: Rect, scale: number): number {
  return view.height / 3 - box.y * scale;
}

/**
 * The view a diagram opens at. It fits the layout's width, never above 100%
 * (`most`, which a stage raises), unless titles would then read under 11px:
 * it opens at LEGIBLE_SCALE
 * instead. A layout that fits across at that scale is centred. A wider one is
 * centred on the anchor, the box to show first (the selected box, else the
 * start box), but never so far that more than the margin shows beside the
 * layout's left or right edge; without an anchor it is centred. The layout's
 * top sits at the margin unless the anchor would then reach below the view:
 * the anchor's top then sits one third of the way down, and the layout's top
 * is never lower than the margin.
 */
export function openingCamera(view: Size, layout: Size, anchor?: Rect, most = 1): Camera {
  const fit = layout.width > 0 ? Math.min(most, (view.width - 2 * MARGIN) / layout.width) : 1;
  const scale = Math.max(LEGIBLE_SCALE, fit);
  const width = layout.width * scale;
  const x = anchor === undefined || width <= view.width
    ? (view.width - width) / 2
    : Math.min(MARGIN, Math.max(view.width - MARGIN - width, view.width / 2 - (anchor.x + anchor.width / 2) * scale));
  const y = anchor !== undefined && MARGIN + (anchor.y + anchor.height) * scale > view.height
    ? Math.min(MARGIN, thirdDown(view, anchor, scale))
    : MARGIN;
  return { x, y, scale };
}

/**
 * The camera that brings a box into view, or undefined when nothing has to
 * move. It pans only along the axes that need it: a box cut by or beyond the
 * left or right edge is centred across, and a box cut by or beyond the top
 * or bottom edge gets its top one third of the way down. The scale stays,
 * but for `least` below.
 *
 * `around` is what the box is read with (the node of the call a frame was
 * gone into from, beside the node shown in that frame): along an axis where
 * it fits the view, it is what comes into view, so the reader keeps where
 * the flow came from; along an axis where it does not fit, the box alone
 * does. Its top goes one third of the way down only as far as its bottom
 * stays in view. Across, the box alone goes to the side of the view away
 * from the rest of `around`, so as much of what leads to it as the view has
 * room for stays in view.
 *
 * `least` lets the camera shrink: where `around` does not fit the view at
 * the camera's scale and fits whole at a scale of `least` or more, the
 * camera takes the largest such scale, what was at the middle of the view
 * staying there, and `around` comes into view. It never enlarges.
 */
export function revealCamera(view: Size, camera: Camera, box: Rect, around?: Rect, least?: number): Camera | undefined {
  const whole = around === undefined || around.width <= 0 || around.height <= 0 ? camera.scale : Math.min((view.width - 2 * MARGIN) / around.width, (view.height - 2 * MARGIN) / around.height);
  const scale = least !== undefined && whole < camera.scale && whole >= least ? whole : camera.scale;
  const ratio = scale / camera.scale;
  const from = ratio === 1 ? camera : { x: view.width / 2 - (view.width / 2 - camera.x) * ratio, y: view.height / 2 - (view.height / 2 - camera.y) * ratio, scale };
  const wide = around !== undefined && around.width * scale <= view.width - 2 * MARGIN ? around : box;
  const tall = around !== undefined && around.height * scale <= view.height - 2 * MARGIN ? around : box;
  const across = within(from.x + wide.x * scale, wide.width * scale, view.width);
  const down = within(from.y + tall.y * scale, tall.height * scale, view.height);
  if (across && down && ratio === 1) return undefined;
  const centred = view.width / 2 - (wide.x + wide.width / 2) * scale;
  // The box alone, its width left room beside it: it stands at the edge away from what it is read with.
  const roomy = around !== undefined && wide === box && box.width * scale <= view.width - 2 * EDGE;
  const x = !roomy ? centred : around.x < box.x ? view.width - EDGE - (box.x + box.width) * scale : around.x + around.width > box.x + box.width ? EDGE - box.x * scale : centred;
  const y = tall === box ? thirdDown(view, box, scale) : Math.min(thirdDown(view, tall, scale), view.height - MARGIN - (tall.y + tall.height) * scale);
  return { x: across ? from.x : x, y: down ? from.y : y, scale };
}

/**
 * The camera that keeps a diagram steady when its view changes size, as a
 * stage's view does when a panel beside it shows or hides or it fills the
 * screen: what was at the middle across stays at the middle across, at the
 * same scale and height, and the box shown (the scene's) comes back into view
 * as a reveal brings it (revealCamera) when the new size cuts it off.
 */
export function resizedCamera(before: Size, after: Size, camera: Camera, shown?: Rect, around?: Rect): Camera {
  const kept = { x: camera.x + (after.width - before.width) / 2, y: camera.y, scale: camera.scale };
  return (shown === undefined ? undefined : revealCamera(after, kept, shown, around)) ?? kept;
}

/** The room kept between a card and the box it describes, and between a card and the view's edges. */
const CARD_GAP = 8;

/** A value kept between two bounds (the lower one wins when they cross). */
function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/**
 * Where a card goes beside a box, in the pixels of the view: to the right of
 * the box, else to its left, else below it, else above it, the first place
 * where it fits whole inside the view without covering the box. Beside the
 * box it lines up with the box's top, below or above it with the box's left
 * edge, moved as little as keeps it inside the view. When it fits nowhere
 * whole it goes below or above the box, where there is more room, kept
 * inside the view even if it then covers part of the box.
 */
export function cardPlace(view: Size, box: Rect, card: Size): { x: number; y: number } {
  const across = clamp(box.x, CARD_GAP, view.width - CARD_GAP - card.width);
  const down = clamp(box.y, CARD_GAP, view.height - CARD_GAP - card.height);
  const right = box.x + box.width + CARD_GAP;
  const left = box.x - CARD_GAP - card.width;
  const below = box.y + box.height + CARD_GAP;
  const above = box.y - CARD_GAP - card.height;
  const tallEnough = card.height <= view.height - 2 * CARD_GAP;
  const wideEnough = card.width <= view.width - 2 * CARD_GAP;
  if (tallEnough && right + card.width <= view.width - CARD_GAP) return { x: right, y: down };
  if (tallEnough && left >= CARD_GAP) return { x: left, y: down };
  if (wideEnough && below + card.height <= view.height - CARD_GAP) return { x: across, y: below };
  if (wideEnough && above >= CARD_GAP) return { x: across, y: above };
  const roomBelow = view.height - (box.y + box.height);
  return { x: across, y: roomBelow >= box.y ? clamp(below, CARD_GAP, view.height - CARD_GAP - card.height) : clamp(above, CARD_GAP, view.height - CARD_GAP - card.height) };
}
