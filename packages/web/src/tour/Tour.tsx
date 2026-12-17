import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Compass } from "lucide-react";
import { CARD_W, placeTour, scrollBlockFor, type Arrow } from "./place.ts";
import { OFFER, STEPS, type TourAction, type TourState } from "./steps.ts";
import "./tour.css";

const WAIT_MS = 4000;

/** The guided tour: an offer on each dashboard load, then 10 steps with a spotlight and a card beside it. */
export function Tour({ state, dispatch }: { state: TourState; dispatch: (a: TourAction) => void }) {
  const [offer, setOffer] = useState(true);
  const startRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (offer) startRef.current?.focus();
  }, [offer]);

  if (offer) {
    return (
      <>
        <div className="tour-dim" onMouseDown={(e) => e.preventDefault()} />
        <div
          className="tour-ask"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tour-offer-title"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setOffer(false);
            }
          }}
        >
          <div className="tour-ic" aria-hidden="true">
            <Compass size={22} strokeWidth={2} />
          </div>
          <h2 id="tour-offer-title">{OFFER.title}</h2>
          <p>{OFFER.body}</p>
          <ul className="tour-list">
            {OFFER.bullets.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <div className="tour-row">
            <button
              ref={startRef}
              type="button"
              className="tour-b go"
              onClick={() => {
                setOffer(false);
                dispatch("start");
              }}
            >
              Start the tour
            </button>
            <button type="button" className="tour-b" onClick={() => setOffer(false)}>
              Explore on my own
            </button>
          </div>
        </div>
      </>
    );
  }

  return state.open ? <Step state={state} dispatch={dispatch} /> : null;
}

function Step({ state, dispatch }: { state: TourState; dispatch: (a: TourAction) => void }) {
  const i = Math.max(0, Math.min(state.i, STEPS.length - 1));
  const step = STEPS[i]!;
  /** null while waiting for the target, true when found, false when it never appeared. */
  const [found, setFound] = useState<boolean | null>(null);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [cardH, setCardH] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);

  // Go to the step's page and poll each frame until its target is on screen.
  useEffect(() => {
    setFound(null);
    setRect(null);
    if (location.hash !== step.route) location.hash = step.route;
    const selector = `[data-tour="${step.target}"]`;
    const startedAt = performance.now();
    let raf = 0;
    const tick = () => {
      if (document.querySelector(selector)) {
        setFound(true);
        return;
      }
      if (performance.now() - startedAt >= WAIT_MS) {
        setFound(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step.route, step.target]);

  // Centre the target, then follow it on scroll and resize.
  useLayoutEffect(() => {
    if (found !== true) return;
    const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
    if (!el) {
      setFound(false);
      return;
    }
    el.scrollIntoView({ block: scrollBlockFor(el.getBoundingClientRect().height, innerHeight) });
    const place = () => {
      const r = el.getBoundingClientRect();
      setRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    place();
    addEventListener("scroll", place, true);
    addEventListener("resize", place);
    return () => {
      removeEventListener("scroll", place, true);
      removeEventListener("resize", place);
    };
  }, [found, step.target]);

  // Focus the card on each step and remember its height for placement.
  useLayoutEffect(() => {
    cardRef.current?.focus({ preventScroll: true });
    setCardH(cardRef.current?.offsetHeight ?? 0);
  }, [i, found]);

  const vw = typeof innerWidth === "number" ? innerWidth : 1440;
  const vh = typeof innerHeight === "number" ? innerHeight : 900;
  const beside = found === true && rect !== null;
  let spot: CSSProperties | null = null;
  let card: CSSProperties = { width: CARD_W };
  let arrow: Arrow = "left";
  if (beside) {
    const p = placeTour(rect, vw, vh, cardH);
    spot = p.spot;
    card = { ...p.card, width: CARD_W };
    arrow = p.arrow;
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      dispatch("skip");
      return;
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      dispatch("next");
      return;
    }
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      if (i > 0) dispatch("back");
      return;
    }
    if (e.key === "Tab") {
      const card = cardRef.current;
      if (!card) return;
      const items = [...card.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (!card.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || active === card)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <>
      {beside ? (
        <div className="tour-block" onMouseDown={(e) => e.preventDefault()} />
      ) : (
        <div className="tour-dim" onMouseDown={(e) => e.preventDefault()} />
      )}
      {spot && <div className="tour-spot" style={spot} aria-hidden="true" />}
      <div
        ref={cardRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`tour-step-title-${i}`}
        className={`tour-tip${beside ? ` arrow-${arrow}` : " centered"}`}
        style={beside ? card : { width: CARD_W }}
        onKeyDown={onKeyDown}
      >
        <div className="tour-row">
          <span className="tour-of">
            {i + 1} of {STEPS.length}
          </span>
          <span className="tour-dots" aria-hidden="true">
            {STEPS.map((s, n) => (
              <i key={s.id} className={n === i ? "on" : undefined} />
            ))}
          </span>
        </div>
        <h2 id={`tour-step-title-${i}`}>{step.title}</h2>
        <p>{step.body}</p>
        <div className="tour-row">
          <button type="button" className="tour-b" onClick={() => dispatch("back")} disabled={i === 0}>
            Back
          </button>
          <button type="button" className="tour-b go" onClick={() => dispatch("next")}>
            {i === STEPS.length - 1 ? "Finish" : "Next"}
          </button>
          <button type="button" className="tour-skip" onClick={() => dispatch("skip")}>
            Skip tour
          </button>
        </div>
      </div>
    </>
  );
}
