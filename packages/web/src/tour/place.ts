/** Where the tour's spotlight and card go for a target's on-screen rectangle. Pure, so it is tested. */

export type Box = { left: number; top: number; width: number; height: number };
export type Arrow = "left" | "right" | "top" | "none";
export type Placement = { spot: Box; card: { left: number; top: number }; arrow: Arrow };

export const PAD = 8;
export const GAP = 24;
export const CARD_W = 360;
export const MARGIN = 12;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/** A target taller than most of the screen is scrolled to its top, so its header shows; others to the centre. */
export function scrollBlockFor(height: number, vh: number): ScrollLogicalPosition {
  return height + PAD * 2 > vh * 0.7 ? "start" : "center";
}

/**
 * The spotlight is the target plus padding, cut to the screen. The card goes right of it if it fits,
 * else left, else below; when none of those has room (a page-wide, page-tall list), it sits in the
 * bottom-right corner over the target, with no arrow, leaving the list's top in view.
 */
export function placeTour(r: Box, vw: number, vh: number, cardH: number): Placement {
  const top = Math.max(r.top - PAD, 0);
  const bottom = Math.min(r.top + r.height + PAD, vh);
  const spot = { left: r.left - PAD, top, width: r.width + PAD * 2, height: Math.max(bottom - top, 0) };
  const h = cardH || 260;
  const fitsBelow = spot.top + spot.height + GAP + h <= vh - MARGIN;

  let left = spot.left + spot.width + GAP;
  let cardTop = spot.top + 19;
  let arrow: Arrow = "left";
  if (left + CARD_W > vw - MARGIN) {
    left = spot.left - GAP - CARD_W;
    arrow = "right";
    if (left < MARGIN) {
      if (fitsBelow) {
        arrow = "top";
        left = spot.left + spot.width / 2 - CARD_W / 2;
        cardTop = spot.top + spot.height + GAP;
      } else {
        arrow = "none";
        left = vw - CARD_W - MARGIN - 16;
        cardTop = vh - h - MARGIN - 16;
      }
    }
  }
  return {
    spot,
    card: { left: clamp(left, MARGIN, vw - CARD_W - MARGIN), top: clamp(cardTop, MARGIN, vh - h - MARGIN) },
    arrow,
  };
}
