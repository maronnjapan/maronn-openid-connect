import { describe, expect, it } from 'vitest';
import { cardPlace, LEGIBLE_SCALE, openingCamera, resizedCamera, revealCamera, STAGE_HEIGHT, STAGE_SCALE, stageScale, type Camera, type Rect, type Size } from './camera';

/** The diagram's gesture box in the 1440x900 pane and in the 1280x800 one, with the one-row toolbar. */
const pane1440: Size = { width: 472, height: 631 };
const pane1280: Size = { width: 405, height: 531 };

/** Layouts with 12px margins: one 320px column (hono /token), two 200px columns, and five. */
const oneColumn: Size = { width: 344, height: 1398 };
const twoColumns: Size = { width: 440, height: 994 };
const fiveColumns: Size = { width: 1088, height: 910 };

/** A box at a layout position: 320px wide alone in its rank, 200px in a rank of two or more. */
const box = (x: number, y: number, width = 320, height = 48): Rect => ({ x, y, width, height });

describe('openingCamera', () => {
  it('should open a layout that fits at 100%, centred across with its top at the margin', () => {
    expect(openingCamera(pane1440, oneColumn, box(12, 12, 320, 36))).toEqual({ x: 64, y: 12, scale: 1 });
  });

  it('should open a narrow layout enlarged on a stage, up to the scale the stage allows and no wider than its area', () => {
    const stage: Size = { width: 820, height: 700 };
    expect(openingCamera(stage, oneColumn, box(12, 12, 320, 36), STAGE_SCALE)).toEqual({ x: expect.closeTo((820 - 344 * STAGE_SCALE) / 2, 9), y: 12, scale: STAGE_SCALE });
    expect(openingCamera(stage, { width: 700, height: 900 }, box(12, 12, 320, 36), STAGE_SCALE)).toEqual({ x: expect.closeTo(12, 9), y: 12, scale: expect.closeTo(796 / 700, 9) });
  });

  it('should fit the width when titles still read at least 11px', () => {
    expect(openingCamera(pane1440, { width: 460, height: 900 }, box(70, 12, 320, 36))).toEqual({ x: expect.closeTo(12, 9), y: 12, scale: expect.closeTo(448 / 460, 9) });
  });

  it('should open at the legible scale, centred without overflow, when fitting the width would read under 11px', () => {
    const camera = openingCamera(pane1280, twoColumns, box(12, 12, 200, 36));
    expect(381 / 440).toBeLessThan(LEGIBLE_SCALE);
    expect(camera).toEqual({ x: expect.closeTo(8.9, 6), y: 12, scale: LEGIBLE_SCALE });
    expect(12.5 * camera.scale).toBeCloseTo(11, 9);
    expect(camera.x + twoColumns.width * camera.scale).toBeLessThan(pane1280.width);
  });

  it('should open a layout too wide for the view on the start box, with no more than the margin beside its left edge', () => {
    expect(openingCamera(pane1440, fiveColumns, box(12, 12, 200, 36))).toEqual({ x: 12, y: 12, scale: LEGIBLE_SCALE });
  });

  it('should centre the anchor across a layout too wide for the view', () => {
    expect(openingCamera(pane1440, fiveColumns, box(228, 300, 200))).toEqual({ x: expect.closeTo(236 - 328 * LEGIBLE_SCALE, 9), y: 12, scale: LEGIBLE_SCALE });
  });

  it('should leave no more than the margin beside the right edge of the layout when the anchor is in its last column', () => {
    const camera = openingCamera(pane1440, fiveColumns, box(876, 12, 200, 36));
    expect(camera.x + fiveColumns.width * camera.scale).toBeCloseTo(pane1440.width - 12, 9);
    expect([camera.y, camera.scale]).toEqual([12, LEGIBLE_SCALE]);
  });

  it('should centre a layout too wide for the view when there is no anchor', () => {
    expect(openingCamera(pane1440, fiveColumns)).toEqual({ x: expect.closeTo((472 - 1088 * LEGIBLE_SCALE) / 2, 9), y: 12, scale: LEGIBLE_SCALE });
  });

  it('should put an anchor below the view, or cut by its bottom edge, one third of the way down', () => {
    expect(openingCamera(pane1440, oneColumn, box(12, 1000))).toEqual({ x: 64, y: expect.closeTo(631 / 3 - 1000, 9), scale: 1 });
    expect(openingCamera(pane1440, oneColumn, box(12, 600))).toEqual({ x: 64, y: expect.closeTo(631 / 3 - 600, 9), scale: 1 });
  });
});

describe('stageScale', () => {
  /** The chart's area on a 1366x768 laptop's stage (the request panel hidden, the scene beside the chart), and on a 1920x1080 screen's. */
  const laptop: Size = { width: 766, height: 381 };
  const desktop: Size = { width: 870, height: 725 };

  it('should let a tall stage open a narrow layout enlarged up to the stage scale', () => {
    expect(stageScale(desktop)).toBe(STAGE_SCALE);
    expect(openingCamera(desktop, oneColumn, box(12, 12, 320, 36), stageScale(desktop)).scale).toBe(STAGE_SCALE);
  });

  it('should open a narrow layout at 100% at most on a short stage, where enlarging it shows fewer of its steps', () => {
    expect(stageScale(laptop)).toBe(1);
    expect(openingCamera(laptop, oneColumn, box(12, 12, 320, 36), stageScale(laptop))).toEqual({ x: expect.closeTo((766 - 344) / 2, 9), y: 12, scale: 1 });
  });

  it('should enlarge only as far as the view keeps the stage height of the layout in sight between the two', () => {
    const view: Size = { width: 900, height: 600 };
    expect(stageScale(view)).toBeCloseTo(600 / STAGE_HEIGHT, 9);
    expect(view.height / stageScale(view)).toBeCloseTo(STAGE_HEIGHT, 9);
  });
});

describe('resizedCamera', () => {
  /** The chart's area beside the scene with the request panel hidden, and below the player with the panel shown, on a 1366x768 laptop. */
  const wide: Size = { width: 766, height: 381 };
  const narrow: Size = { width: 726, height: 203 };
  const camera: Camera = { x: 211, y: 12, scale: 1 };

  it('should keep the middle across in the middle, at the same scale and height, when the view widens or narrows', () => {
    expect(resizedCamera(narrow, wide, camera)).toEqual({ x: 231, y: 12, scale: 1 });
    expect(resizedCamera(wide, { width: 946, height: 491 }, camera)).toEqual({ x: 301, y: 12, scale: 1 });
    expect(resizedCamera(wide, narrow, camera)).toEqual({ x: 191, y: 12, scale: 1 });
  });

  it('should leave the box shown where it is when the new size still shows it whole', () => {
    expect(resizedCamera(narrow, wide, camera, box(12, 100))).toEqual({ x: 231, y: 12, scale: 1 });
  });

  it('should bring the box shown back one third of the way down when the new size cuts it off', () => {
    expect(resizedCamera(wide, narrow, camera, box(12, 300))).toEqual({ x: 191, y: expect.closeTo(203 / 3 - 300, 9), scale: 1 });
  });
});

describe('revealCamera', () => {
  /** The one-column layout as it opens in the 1440x900 pane. */
  const opened: Camera = { x: 64, y: 12, scale: 1 };
  /** The five-column layout as it opens on its start box. */
  const openedWide: Camera = { x: 12, y: 12, scale: LEGIBLE_SCALE };

  it('should leave a wholly visible box where it is, even one touching the bottom edge', () => {
    expect(revealCamera(pane1440, opened, box(12, 300))).toBeUndefined();
    expect(revealCamera(pane1440, opened, box(12, 571))).toBeUndefined();
  });

  it('should move a box below the view one third of the way down at the same scale', () => {
    const camera = revealCamera(pane1440, opened, box(12, 1000));
    expect(camera).toEqual({ x: 64, y: expect.closeTo(631 / 3 - 1000, 9), scale: 1 });
    expect(revealCamera(pane1440, camera!, box(12, 1000))).toBeUndefined();
  });

  it('should move a box above the view one third of the way down at the same scale', () => {
    expect(revealCamera(pane1440, { x: 64, y: -800, scale: 1 }, box(12, 300))).toEqual({ x: 64, y: expect.closeTo(631 / 3 - 300, 9), scale: 1 });
  });

  it('should centre a box off to the right across the view at the same scale', () => {
    const camera = revealCamera(pane1440, openedWide, box(876, 100, 200));
    expect(camera).toEqual({ x: expect.closeTo(236 - 976 * LEGIBLE_SCALE, 9), y: 12, scale: LEGIBLE_SCALE });
    expect(revealCamera(pane1440, camera!, box(876, 100, 200))).toBeUndefined();
  });

  it('should pan only across for a box in view vertically but cut at the right edge', () => {
    expect(revealCamera(pane1280, { x: 12, y: 12, scale: 1 }, box(228, 100, 200))).toEqual({ x: 405 / 2 - 328, y: 12, scale: 1 });
  });

  it('should pan both ways for a box off to the side and below the view', () => {
    expect(revealCamera(pane1440, openedWide, box(660, 800, 200))).toEqual({
      x: expect.closeTo(236 - 760 * LEGIBLE_SCALE, 9),
      y: expect.closeTo(631 / 3 - 800 * LEGIBLE_SCALE, 9),
      scale: LEGIBLE_SCALE,
    });
  });

  describe('with what the box is read with', () => {
    /** A stage just wide enough for the node of a call and a node of the chart of its inside beside it. */
    const stage: Size = { width: 1090, height: 500 };
    const atRoot: Camera = { x: 12, y: 12, scale: 1 };
    /** The node of the call in the root's chart, and a node of the inside, to its right. */
    const call = box(24, 240, 300, 56);
    const inside = box(788, 320, 300, 56);
    const both: Rect = { x: 24, y: 240, width: 1064, height: 136 };

    it('should bring both into view, centred across, when they fit the view together', () => {
      const camera = revealCamera(stage, atRoot, inside, both);

      expect(camera).toEqual({ x: 1090 / 2 - (24 + 1064 / 2), y: 12, scale: 1 });
      // The node of the call stays in view, with the node shown.
      expect(camera === undefined ? [] : [camera.x + call.x, camera.x + inside.x + inside.width]).toEqual([13, 1077]);
      expect(revealCamera(stage, camera!, inside, both)).toBeUndefined();
    });

    it('should bring the box alone into view along an axis where the two do not fit', () => {
      const narrow: Size = { width: 726, height: 500 };

      // The node of the call is to the left: the box stands at the right edge, so what leads to it stays in view as far as the view has room.
      expect(revealCamera(narrow, atRoot, inside, both)).toEqual({ x: 726 - 24 - (788 + 300), y: 12, scale: 1 });
      // Too far apart down the view: the box alone gets its top a third of the way down, while both come into view across.
      const far: Rect = { x: 24, y: 240, width: 1064, height: 900 };
      const below = box(788, 1084, 300, 56);
      expect(revealCamera(stage, atRoot, below, far)).toEqual({ x: 1090 / 2 - (24 + 1064 / 2), y: expect.closeTo(500 / 3 - 1084, 9), scale: 1 });
    });

    it('should keep the bottom of the two in view when their top goes a third of the way down', () => {
      const tall: Rect = { x: 24, y: 600, width: 1064, height: 400 };
      const camera = revealCamera(stage, atRoot, box(788, 944, 300, 56), tall);

      // A third of the way down would put the bottom at 166 + 400 = 566, below the view: the bottom stays a margin above the edge.
      expect(camera?.y).toBe(500 - 12 - 1000);
      expect(revealCamera(stage, camera!, box(788, 944, 300, 56), tall)).toBeUndefined();
    });

    it('should leave the view where it is while both stay wholly visible', () => {
      expect(revealCamera(stage, { x: -11, y: 12, scale: 1 }, inside, both)).toBeUndefined();
    });

    it('should put the box alone at the left edge when what it is read with lies to its right', () => {
      const narrow: Size = { width: 726, height: 500 };
      const camera = revealCamera(narrow, { x: -900, y: 12, scale: 1 }, call, both);

      expect(camera).toEqual({ x: 24 - 24, y: 12, scale: 1 });
    });

    it('should centre a box too wide to leave room beside it', () => {
      const slim: Size = { width: 330, height: 500 };

      expect(revealCamera(slim, atRoot, inside, both)?.x).toBe(330 / 2 - (788 + 150));
    });

    describe('and a scale it may shrink to', () => {
      it('should shrink just enough for both to fit, and bring them into view', () => {
        const view: Size = { width: 990, height: 500 };
        const camera = revealCamera(view, atRoot, inside, both, 0.88);

        expect(camera?.scale).toBeCloseTo((990 - 24) / 1064, 9);
        expect(camera === undefined ? [] : [camera.x + both.x * camera.scale, camera.x + (both.x + both.width) * camera.scale]).toEqual([expect.closeTo(12, 9), expect.closeTo(978, 9)]);
        // What was at the middle of the view down stays there: nothing down had to move.
        expect(camera === undefined ? undefined : (250 - camera.y) / camera.scale).toBeCloseTo(250 - 12, 9);
        expect(revealCamera(view, camera!, inside, both, 0.88)).toBeUndefined();
      });

      it('should keep its scale where both would fit only under the least scale', () => {
        const narrow: Size = { width: 726, height: 500 };

        expect(revealCamera(narrow, atRoot, inside, both, 0.88)).toEqual({ x: 726 - 24 - (788 + 300), y: 12, scale: 1 });
      });

      it('should never enlarge', () => {
        const wide: Size = { width: 2400, height: 900 };

        expect(revealCamera(wide, { x: 12, y: 12, scale: 0.5 }, inside, both, 0.88)).toBeUndefined();
        expect(revealCamera(wide, { x: -2000, y: 12, scale: 0.5 }, inside, both, 0.88)?.scale).toBe(0.5);
      });

      it('should keep its scale without one', () => {
        expect(revealCamera({ width: 990, height: 500 }, atRoot, inside, both)?.scale).toBe(1);
      });
    });
  });
});

describe('cardPlace', () => {
  const card: Size = { width: 300, height: 180 };
  const covers = (at: { x: number; y: number }, rect: Rect) => at.x < rect.x + rect.width && rect.x < at.x + card.width && at.y < rect.y + rect.height && rect.y < at.y + card.height;

  it('should put a card to the right of a box, lined up with its top, when it fits there', () => {
    expect(cardPlace({ width: 900, height: 600 }, box(40, 100), card)).toEqual({ x: 368, y: 100 });
  });

  it('should put a card to the left of a box at the right of the view', () => {
    expect(cardPlace({ width: 900, height: 600 }, box(560, 100), card)).toEqual({ x: 252, y: 100 });
  });

  it('should put a card below a box in a narrow view, and above it at the bottom of the view', () => {
    const phone: Size = { width: 389, height: 640 };
    expect(cardPlace(phone, box(20, 100), card)).toEqual({ x: 20, y: 156 });
    expect(cardPlace(phone, box(20, 500), card)).toEqual({ x: 20, y: 312 });
    expect([covers(cardPlace(phone, box(20, 100), card), box(20, 100)), covers(cardPlace(phone, box(20, 500), card), box(20, 500))]).toEqual([false, false]);
  });

  it('should keep a card inside the view when its box is cut by an edge', () => {
    expect(cardPlace({ width: 900, height: 600 }, box(-100, -20), card)).toEqual({ x: 228, y: 8 });
    expect(cardPlace({ width: 389, height: 640 }, box(200, 300), card)).toEqual({ x: 81, y: 356 });
  });

  it('should keep a card that fits nowhere whole inside the view, on the side with more room', () => {
    expect(cardPlace({ width: 389, height: 300 }, box(20, 100, 320, 48), card)).toEqual({ x: 20, y: 112 });
    expect(cardPlace({ width: 389, height: 300 }, box(20, 130, 320, 48), card)).toEqual({ x: 20, y: 8 });
  });
});
