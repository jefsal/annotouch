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

/*
 * Geometry from the design, relative to the pointer tip. The sample stroke ends
 * at the tip and the card sits below and to the right of it.
 */
const STROKE_PATH =
  "M6 70 C 40 20, 70 20, 92 52 S 140 86, 170 46 S 220 10, 238 30";
const STROKE_TIP = { x: 238, y: 30 };
const CARD_OFFSET = { x: 28, y: 27 };
const CARD_WIDTH = 228;
const CARD_HEIGHT = 84;
const EDGE_MARGIN = 16;
const TOOLBAR_CLEARANCE = 80;

/** The page is white in both themes, so a white pen falls back to ink. */
const WHITE_PEN = "#ffffff";
const WHITE_PEN_FALLBACK = "#171923";

interface Point {
  x: number;
  y: number;
}

interface DrawHintProps {
  /**
   * True while a document is open and nothing else wants the reader's
   * attention: no dialog, settings panel, text draft, or tool mode.
   */
  isEligible: boolean;
  penColor: string;
  idleMs?: number;
}

/**
 * Nudges a reader who has a PDF open but has not drawn yet. After `idleMs`
 * without input it plays a demonstration at the pointer: a cursor draws a
 * stroke in the current pen color, then a card explaining Space slides out from
 * behind it. With reduced motion the stroke and card simply appear. The first Space press retires it for good; any other input
 * while it is showing dismisses it for the rest of the page load.
 */
export function DrawHint({
  isEligible,
  penColor,
  idleMs = DRAW_HINT_IDLE_MS,
}: DrawHintProps) {
  const [isRetired, setIsRetired] = useState(getInitialDrawHintLearned);
  const [tip, setTip] = useState<Point | null>(null);
  const pointerRef = useRef<Point | null>(null);
  const isVisible = tip !== null;

  useLayoutEffect(() => {
    if (isRetired) return;

    const trackPointer = (event: PointerEvent): void => {
      const target = event.target;
      if (target instanceof Element && target.closest("#pages-container")) {
        pointerRef.current = { x: event.clientX, y: event.clientY };
      }
    };

    window.addEventListener("pointermove", trackPointer, true);
    return () => {
      window.removeEventListener("pointermove", trackPointer, true);
    };
  }, [isRetired]);

  useLayoutEffect(() => {
    if (isRetired || !isEligible) {
      setTip(null);
      return;
    }

    let timer: number | undefined;

    const restartTimer = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setTip(getAnchor(pointerRef.current));
      }, idleMs);
    };

    const handleActivity = (): void => {
      if (isVisible) {
        setIsRetired(true);
        return;
      }

      restartTimer();
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.code === "Space" && !isInteractiveTarget(event.target)) {
        persistDrawHintLearned();
        setIsRetired(true);
        return;
      }

      handleActivity();
    };

    if (!isVisible) {
      restartTimer();
    }

    // Capture, so canvas and editor handlers cannot hide input from the hint.
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerdown", handleActivity, true);
    window.addEventListener("wheel", handleActivity, {
      capture: true,
      passive: true,
    });
    window.addEventListener("scroll", handleActivity, true);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerdown", handleActivity, true);
      window.removeEventListener("wheel", handleActivity, true);
      window.removeEventListener("scroll", handleActivity, true);
    };
  }, [isRetired, isEligible, isVisible, idleMs]);

  if (isRetired) return null;

  const strokeColor =
    penColor.toLowerCase() === WHITE_PEN ? WHITE_PEN_FALLBACK : penColor;

  return (
    <>
      <div
        class="sr-only"
        aria-live="polite"
        data-testid="draw-hint-announcement"
      >
        {tip ? HINT_ANNOUNCEMENT : ""}
      </div>
      {tip && (
        <div
          class="draw-hint pointer-events-none fixed z-10 animate-draw-hint-fade"
          style={{ left: `${tip.x}px`, top: `${tip.y}px` }}
          aria-hidden="true"
          data-testid="draw-hint"
        >
          {/*
           * The stroke's own coordinate space, so the cursor can ride the same
           * path the stroke is drawn along.
           */}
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
              left: `${CARD_OFFSET.x}px`,
              top: `${CARD_OFFSET.y}px`,
              width: `${CARD_WIDTH}px`,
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
          {/* Drawn last so the card slides out from behind it. */}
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

/** Pressed in step with the cursor, the way Space is held while drawing. */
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

/**
 * Where the pointer tip goes: the last place the pointer was over a page, or
 * the middle of the viewport if it never was. Clamped so the stroke and card
 * stay clear of the toolbar and the window edges.
 */
function getAnchor(pointer: Point | null): Point {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const point = pointer ?? { x: width / 2, y: height / 2 };

  const minX = STROKE_TIP.x + EDGE_MARGIN;
  const maxX = width - CARD_OFFSET.x - CARD_WIDTH - EDGE_MARGIN;
  const minY = STROKE_TIP.y + TOOLBAR_CLEARANCE;
  const maxY = height - CARD_OFFSET.y - CARD_HEIGHT - EDGE_MARGIN;

  return {
    x: clamp(point.x, minX, Math.max(minX, maxX)),
    y: clamp(point.y, minY, Math.max(minY, maxY)),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
