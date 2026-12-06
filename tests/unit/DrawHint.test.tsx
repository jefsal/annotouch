import { act, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DRAW_HINT_IDLE_MS, DrawHint } from "../../src/components/DrawHint";

const LEARNED_KEY = "annotouch-draw-hint-learned";

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("DrawHint", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("appears after the idle delay and announces itself", () => {
    render(<DrawHint isEligible penColor="#e11d48" />);

    advance(DRAW_HINT_IDLE_MS - 1);
    expect(screen.queryByTestId("draw-hint")).toBeNull();

    advance(1);
    expect(screen.getByTestId("draw-hint")).toBeTruthy();
    expect(screen.getByTestId("draw-hint-announcement").textContent).toContain(
      "Hold Space to draw"
    );
  });

  it("does not count down while ineligible", () => {
    const { rerender } = render(
      <DrawHint isEligible={false} penColor="#e11d48" />
    );

    advance(DRAW_HINT_IDLE_MS * 2);
    expect(screen.queryByTestId("draw-hint")).toBeNull();

    rerender(<DrawHint isEligible penColor="#e11d48" />);
    advance(DRAW_HINT_IDLE_MS);
    expect(screen.getByTestId("draw-hint")).toBeTruthy();
  });

  it("restarts the countdown on input", () => {
    render(<DrawHint isEligible penColor="#e11d48" />);

    advance(DRAW_HINT_IDLE_MS - 100);
    fireEvent.wheel(window);
    advance(DRAW_HINT_IDLE_MS - 100);
    expect(screen.queryByTestId("draw-hint")).toBeNull();

    advance(100);
    expect(screen.getByTestId("draw-hint")).toBeTruthy();
  });

  it("retires for good on the first Space press", () => {
    render(<DrawHint isEligible penColor="#e11d48" />);
    advance(DRAW_HINT_IDLE_MS);

    fireEvent.keyDown(document.body, { code: "Space", key: " " });

    expect(screen.queryByTestId("draw-hint")).toBeNull();
    expect(localStorage.getItem(LEARNED_KEY)).toBe("true");
  });

  it("ignores Space typed into a control", () => {
    render(
      <>
        <input aria-label="field" />
        <DrawHint isEligible penColor="#e11d48" />
      </>
    );

    fireEvent.keyDown(screen.getByLabelText("field"), { code: "Space" });

    expect(localStorage.getItem(LEARNED_KEY)).toBeNull();
  });

  it("dismisses for the page load on other input without persisting", () => {
    render(<DrawHint isEligible penColor="#e11d48" />);
    advance(DRAW_HINT_IDLE_MS);

    fireEvent.pointerDown(window);
    expect(screen.queryByTestId("draw-hint")).toBeNull();

    advance(DRAW_HINT_IDLE_MS * 2);
    expect(screen.queryByTestId("draw-hint")).toBeNull();
    expect(localStorage.getItem(LEARNED_KEY)).toBeNull();
  });

  it("still learns from Space after a dismissal", () => {
    render(<DrawHint isEligible penColor="#e11d48" />);
    advance(DRAW_HINT_IDLE_MS);
    fireEvent.pointerDown(window);

    fireEvent.keyDown(document.body, { code: "Space", key: " " });

    expect(localStorage.getItem(LEARNED_KEY)).toBe("true");
  });

  it("never appears once learned", () => {
    localStorage.setItem(LEARNED_KEY, "true");
    render(<DrawHint isEligible penColor="#e11d48" />);

    advance(DRAW_HINT_IDLE_MS * 2);
    expect(screen.queryByTestId("draw-hint")).toBeNull();
  });
});
