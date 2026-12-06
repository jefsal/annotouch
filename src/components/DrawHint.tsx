import type { JSX } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { isInteractiveTarget } from "../annotator";
import {
  getInitialDrawHintLearned,
  persistDrawHintLearned,
} from "../app/preferences";

export const DRAW_HINT_IDLE_MS = 10_000;

const HINT_TITLE = "Hold to draw";
const HINT_DETAIL =
  "Keep it held and move the pointer. Let go to lift the pen.";
const HINT_ANNOUNCEMENT = `Hold Space to draw. ${HINT_DETAIL}`;

// design geometry, relative to the pointer tip: stroke ends there, card sits below right
const STROKE_PATH =
  "M6 70 C 40 20, 70 20, 92 52 S 140 86, 170 46 S 220 10, 238 30";
const STROKE_TIP = { x: 238, y: 30 };
const CARD_OFFSET = { x: 28, y: 27 };
const CARD_WIDTH = 228;
const CARD_HEIGHT = 92;
const EDGE_MARGIN = 16;
const TOOLBAR_CLEARANCE = 80;

// pages stay white in both themes, so a white pen would vanish
const WHITE_PEN = "#ffffff";
const WHITE_PEN_FALLBACK = "#171923";

interface Point {
  x: number;
  y: number;
}

interface DrawHintProps {
  isEligible: boolean;
  penColor: string;
}

/**
 * after DRAW_HINT_IDLE_MS without input, a cursor draws a sample stroke at the
 * pointer and a card explaining Space slides out from behind it (static under
 * reduced motion). first Space draw retires it for good; other input while
 * showing hides it until reload.
 */
export function DrawHint({ isEligible, penColor }: DrawHintProps) {
  const [isLearned, setIsLearned] = useState(getInitialDrawHintLearned);
  const [isDismissed, setIsDismissed] = useState(false);
  const [tip, setTip] = useState<Point | null>(null);
  const pointerRef = useRef<Point | null>(null);
  const isVisible = tip !== null;

  // independent of eligibility, so a dismissed hint still learns
  useLayoutEffect(() => {
    if (isLearned) return;

    const trackPointer = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Element && target.closest(".page-shell")) {
        pointerRef.current = { x: event.clientX, y: event.clientY };
      }
    };

    const learnOnSpace = (event: KeyboardEvent): void => {
      if (event.code === "Space" && !isInteractiveTarget(event.target)) {
        persistDrawHintLearned();
        setIsLearned(true);
      }
    };

    // capture: canvas and editor handlers stop propagation
    window.addEventListener("pointermove", trackPointer, true);
    window.addEventListener("keydown", learnOnSpace, true);
    return () => {
      window.removeEventListener("pointermove", trackPointer, true);
      window.removeEventListener("keydown", learnOnSpace, true);
    };
  }, [isLearned]);

  useLayoutEffect(() => {
    if (isLearned || isDismissed || !isEligible) {
      setTip(null);
      return;
    }

    let timer: number | undefined;

    const restartTimer = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setTip(getAnchor(pointerRef.current));
      }, DRAW_HINT_IDLE_MS);
    };

    const handleActivity = (): void => {
      if (isVisible) {
        setIsDismissed(true);
        return;
      }

      restartTimer();
    };

    if (!isVisible) {
      restartTimer();
    }

    window.addEventListener("keydown", handleActivity, true);
    window.addEventListener("pointerdown", handleActivity, true);
    window.addEventListener("wheel", handleActivity, {
      capture: true,
      passive: true,
    });
    window.addEventListener("scroll", handleActivity, true);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleActivity, true);
      window.removeEventListener("pointerdown", handleActivity, true);
      window.removeEventListener("wheel", handleActivity, true);
      window.removeEventListener("scroll", handleActivity, true);
    };
  }, [isLearned, isDismissed, isEligible, isVisible]);

  if (isLearned || isDismissed) return null;

  let card = CARD_OFFSET;
  if (tip) {
    card = getCardOffset(tip);
  }

  let strokeColor = penColor;
  if (penColor.toLowerCase() === WHITE_PEN) {
    strokeColor = WHITE_PEN_FALLBACK;
  }

  return (
    <>
      <div
        class="sr-only"
        aria-live="polite"
        data-testid="draw-hint-announcement"
      >
        {tip && HINT_ANNOUNCEMENT}
      </div>
      {tip && (
        <div
          class="pointer-events-none fixed z-10 animate-draw-hint-fade"
          style={{ left: `${tip.x}px`, top: `${tip.y}px` }}
          aria-hidden="true"
          data-testid="draw-hint"
        >
          {/* stroke coordinate space; the cursor rides the same path */}
          <div
            class="absolute h-[90px] w-[260px]"
            style={{ left: `${-STROKE_TIP.x}px`, top: `${-STROKE_TIP.y}px` }}
          >
            <svg
              class="absolute inset-0"
              width="260"
              height="90"
              viewBox="0 0 260 90"
              fill="none"
            >
              <path
                class="motion-safe:hidden"
                d={STROKE_PATH}
                stroke={strokeColor}
                stroke-opacity="0.35"
                stroke-width="3"
                stroke-linecap="round"
                stroke-dasharray="2 8"
              />
              <path
                class="motion-reduce:hidden animate-draw-hint-stroke"
                d={STROKE_PATH}
                pathLength={1}
                stroke={strokeColor}
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-dasharray="1 1"
              />
            </svg>
          </div>
          <div
            class="absolute flex origin-top-left flex-col gap-1.5 rounded-dialog rounded-tl-[2px] bg-(--color-hint-surface) px-3.5 py-3 shadow-(--shadow-hint) motion-safe:animate-draw-hint-card"
            style={{
              left: `${card.x}px`,
              top: `${card.y}px`,
              width: `${CARD_WIDTH}px`,
              "--hint-card-from-x": `${-card.x}px`,
              "--hint-card-from-y": `${-card.y}px`,
            }}
          >
            <div class="flex items-center gap-2">
              <SpaceKey />
              <span class="text-[14px] leading-5 font-semibold text-(--color-hint-text)">
                {HINT_TITLE}
              </span>
            </div>
            <span class="text-[13px] leading-[18px] text-(--color-hint-detail)">
              {HINT_DETAIL}
            </span>
          </div>
          {/* drawn last so the card slides out from behind it */}
          <HintPointer class="absolute -left-0.5 -top-0.5 motion-safe:hidden" />
          <div
            class="absolute h-[90px] w-[260px] motion-reduce:hidden"
            style={{ left: `${-STROKE_TIP.x}px`, top: `${-STROKE_TIP.y}px` }}
          >
            <HintPointer
              class="absolute left-0 top-0 animate-draw-hint-cursor"
              style={{
                "offset-path": `path("${STROKE_PATH}")`,
                "offset-anchor": "2px 2px",
                "offset-rotate": "0deg",
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}

// pressed in step with the cursor, like holding Space while drawing
function SpaceKey() {
  return (
    <span class="flex h-6 w-16 shrink-0 items-center justify-center rounded-md border border-b-[3px] border-(--color-hint-key-border) bg-(--color-hint-key) text-[12px] font-semibold text-white motion-safe:animate-draw-hint-key">
      space
    </span>
  );
}

interface HintPointerProps {
  class: string;
  style?: JSX.CSSProperties;
}

function HintPointer({ class: className, style }: HintPointerProps) {
  return (
    <svg
      class={className}
      style={style}
      width="20"
      height="26"
      viewBox="0 0 20 26"
      fill="none"
    >
      <path
        d="M2 2 L2 21 L7 16.5 L10.5 24 L13.5 22.6 L10 15.2 L17 15.2 Z"
        fill="#171923"
        stroke="#ffffff"
        stroke-width="1.5"
        stroke-linejoin="round"
      />
    </svg>
  );
}

// last pointer spot over a page, else viewport center; clamped only so the
// stroke, which runs left of the tip, clears the toolbar and left edge
function getAnchor(pointer: Point | null): Point {
  const point = pointer ?? {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  };

  return {
    x: Math.max(point.x, STROKE_TIP.x + EDGE_MARGIN),
    y: Math.max(point.y, STROKE_TIP.y + TOOLBAR_CLEARANCE),
  };
}

// card stays below right of the tip unless that leaves the window
function getCardOffset(tip: Point): Point {
  const maxLeft = window.innerWidth - CARD_WIDTH - EDGE_MARGIN;
  const x = Math.min(tip.x + CARD_OFFSET.x, maxLeft) - tip.x;

  let y = CARD_OFFSET.y;
  if (tip.y + CARD_OFFSET.y + CARD_HEIGHT > window.innerHeight - EDGE_MARGIN) {
    y = -CARD_OFFSET.y - CARD_HEIGHT;
  }

  return { x, y };
}
