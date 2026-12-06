import type { ComponentChildren, Ref } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { PEN_COLORS, PEN_WIDTHS, THEMES } from "../app/config";
import {
  canExport,
  canRedo,
  canUndo,
  canZoomIn,
  canZoomOut,
  hasDocument,
  type AppState,
} from "../app/state";
import { cx, FOCUS_RING } from "./classNames";
import { ColorSwatch } from "./ColorSwatch";
import { ControlButton } from "./ControlButton";
import { DocumentViewport } from "./DocumentViewport";
import { DrawHint } from "./DrawHint";
import { SettingsPanel } from "./SettingsPanel";
import { ShortcutDialog } from "./ShortcutDialog";

const TOOLBAR_INACTIVITY_MS = 30_000;

export interface AppShellProps {
  state: AppState;
  workspaceRef: Ref<HTMLElement>;
  pagesRef: Ref<HTMLDivElement>;
  settingsButtonRef: Ref<HTMLButtonElement>;
  settingsPanelRef: Ref<HTMLDivElement>;
  onOpenFile: (file: File | undefined) => void;
  onDropFile: (file: File | undefined) => void;
  onToggleTheme: () => void;
  onSelectColor: (color: string) => void;
  onCycleWidth: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onExport: () => void;
  onToggleSettings: () => void;
  onShowHistoryControlsChange: (showHistoryControls: boolean) => void;
  onBackgroundImageVisibilityChange: (isVisible: boolean) => void;
  onOpenShortcuts: () => void;
  onCloseShortcuts: () => void;
}

const TOOLBAR_CONTROL_TEXT = "text-sm";

export function AppShell(props: AppShellProps) {
  const { state } = props;
  const [isToolbarVisible, setIsToolbarVisible] = useState(true);
  const toolbarTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const pauseToolbarTimer = (): void => {
      if (toolbarTimerRef.current === undefined) return;

      window.clearTimeout(toolbarTimerRef.current);
      toolbarTimerRef.current = undefined;
    };

    const restartToolbarTimer = (): void => {
      setIsToolbarVisible(true);
      pauseToolbarTimer();

      toolbarTimerRef.current = window.setTimeout(() => {
        toolbarTimerRef.current = undefined;
        setIsToolbarVisible(false);
      }, TOOLBAR_INACTIVITY_MS);
    };

    const handleVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") {
        pauseToolbarTimer();
        return;
      }

      restartToolbarTimer();
    };

    restartToolbarTimer();
    // Observe activity during capture so editor/canvas handlers cannot hide it
    // from the toolbar by stopping propagation.
    window.addEventListener("keydown", restartToolbarTimer, true);
    window.addEventListener("pointermove", restartToolbarTimer, true);
    window.addEventListener("pointerdown", restartToolbarTimer, true);
    window.addEventListener("wheel", restartToolbarTimer, {
      capture: true,
      passive: true,
    });
    window.addEventListener("scroll", restartToolbarTimer, true);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", pauseToolbarTimer);
    window.addEventListener("focus", restartToolbarTimer);

    return () => {
      window.removeEventListener("keydown", restartToolbarTimer, true);
      window.removeEventListener("pointermove", restartToolbarTimer, true);
      window.removeEventListener("pointerdown", restartToolbarTimer, true);
      window.removeEventListener("wheel", restartToolbarTimer, true);
      window.removeEventListener("scroll", restartToolbarTimer, true);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", pauseToolbarTimer);
      window.removeEventListener("focus", restartToolbarTimer);
      pauseToolbarTimer();
    };
  }, []);

  return (
    <main class="app-shell relative grid h-screen min-h-screen grid-rows-[1fr]">
      <Toolbar {...props} isVisible={isToolbarVisible} />
      <DocumentViewport
        workspaceRef={props.workspaceRef}
        pagesRef={props.pagesRef}
        hasDocument={hasDocument(state)}
        isBusy={state.isBusy}
        onDropFile={props.onDropFile}
      />
      <SettingsPanel
        buttonRef={props.settingsButtonRef}
        panelRef={props.settingsPanelRef}
        isOpen={state.isSettingsOpen}
        showHistoryControls={state.toolbar.showHistoryControls}
        isBackgroundImageVisible={state.isBackgroundImageVisible}
        onToggle={props.onToggleSettings}
        onShowHistoryControlsChange={props.onShowHistoryControlsChange}
        onBackgroundImageVisibilityChange={
          props.onBackgroundImageVisibilityChange
        }
        onOpenShortcuts={props.onOpenShortcuts}
      />
      <ShortcutDialog
        isOpen={state.isShortcutDialogOpen}
        onClose={props.onCloseShortcuts}
      />
      <DrawHint
        isEligible={isDrawHintEligible(state)}
        penColor={state.pen.color}
      />
    </main>
  );
}

/**
 * The draw hint waits for an open, untouched document and stays out of the way
 * of every other mode, dialog, and panel.
 */
function isDrawHintEligible(state: AppState): boolean {
  return (
    hasDocument(state) &&
    !state.isBusy &&
    !state.isTextMode &&
    !state.isHighlightMode &&
    !state.hasTextDraft &&
    !state.isSettingsOpen &&
    !state.isShortcutDialogOpen &&
    state.history.annotationCount === 0
  );
}

function Toolbar({
  state,
  onOpenFile,
  onToggleTheme,
  onSelectColor,
  onCycleWidth,
  onUndo,
  onRedo,
  onZoomIn,
  onZoomOut,
  onExport,
  isVisible,
}: AppShellProps & { isVisible: boolean }) {
  const isNight = state.theme === THEMES.NIGHT;
  const currentWidth =
    PEN_WIDTHS.find((width) => width.value === state.pen.width) ??
    PEN_WIDTHS[0];
  const nextWidth =
    PEN_WIDTHS[(PEN_WIDTHS.indexOf(currentWidth) + 1) % PEN_WIDTHS.length] ??
    currentWidth;

  return (
    <header
      class={cx(
        `toolbar isolate fixed inset-x-0 top-0 z-20 flex min-h-16 items-end
        gap-2.5 px-4 py-2.5
        transition-[transform,opacity] duration-200 ease-out
        motion-reduce:transition-none max-compact:min-h-14 max-compact:gap-1.5
        max-compact:px-2 max-compact:py-2 max-tight:min-h-12
        max-tight:gap-[5px] max-tight:px-1.5 max-tight:py-1.5`,
        isVisible
          ? "pointer-events-auto translate-y-0 opacity-100"
          : "pointer-events-none -translate-y-full opacity-0"
      )}
    >
      <div class="toolbar-progressive-blur" aria-hidden="true">
        <span class="toolbar-progressive-blur__layer toolbar-progressive-blur__layer--strong" />
        <span class="toolbar-progressive-blur__layer toolbar-progressive-blur__layer--medium" />
        <span class="toolbar-progressive-blur__layer toolbar-progressive-blur__layer--soft" />
        <span class="toolbar-progressive-blur__layer toolbar-progressive-blur__layer--faint" />
      </div>
      <div
        class={cx(
          // Every toolbar item is one control height with its content centred,
          // so the bar's `items-end` lines the contents up rather than just
          // their boxes.
          "brand-block mr-1 grid h-9 content-center min-w-[118px] gap-px max-compact:mr-0",
          "max-compact:flex-[0_0_92px] max-compact:min-w-23",
          "max-tight:basis-[78px] max-tight:min-w-[78px] max-micro:hidden",
          hasDocument(state) && "max-compact:hidden"
        )}
      >
        <button
          id="theme-toggle"
          class={cx(
            "brand cursor-pointer border-0 bg-transparent p-0 text-left text-base",
            "leading-[1.1] font-bold text-text-primary max-compact:text-[15px]",
            "max-tight:text-[14px]",
            FOCUS_RING
          )}
          type="button"
          aria-label="night mode"
          aria-keyshortcuts="N"
          aria-pressed={isNight}
          title={
            isNight ? "switch to light mode (N)" : "switch to night mode (N)"
          }
          onClick={onToggleTheme}
        >
          annotouch
        </button>
      </div>
      <label
        class={cx(
          "file-control text-text-muted grid size-9 flex-none cursor-pointer",
          "place-items-center rounded-control border-none bg-transparent",
          "hover:bg-surface/45 hover:text-text-primary max-tight:size-[34px]",
          state.isBusy && "cursor-default opacity-50"
        )}
        title="open PDF"
      >
        <input
          id="pdf-input"
          class="file-input sr-only"
          type="file"
          accept="application/pdf"
          aria-label="open PDF"
          disabled={state.isBusy}
          onClick={(event) => {
            event.currentTarget.value = "";
          }}
          onChange={(event) => {
            onOpenFile(event.currentTarget.files?.[0]);
          }}
        />
        <svg
          class="size-[17px] fill-none stroke-current stroke-[1.8]
            [stroke-linecap:round] [stroke-linejoin:round]"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M3.5 7.5h6l2-2h9v13h-17z" />
          <path d="M12 9v6M9 12h6" />
        </svg>
      </label>
      <div
        class="toolbar-section inline-flex h-9 flex-none items-center gap-2
          rounded-control px-[5px] py-[3px] max-compact:h-[38px]
          max-compact:gap-1.5 max-compact:px-1 max-compact:py-0.5
          max-tight:h-[34px] max-tight:px-0.5 max-tight:py-0.5"
      >
        <div
          id="color-controls"
          class="pen-color-group inline-flex items-center gap-2
            max-compact:gap-1.5 max-tight:gap-[3px]"
          role="group"
          aria-label="pen color"
        >
          {PEN_COLORS.map((color, index) => (
            <ColorSwatch
              key={color.value}
              color={color}
              shortcut={index + 1}
              isSelected={color.value === state.pen.color}
              onSelect={onSelectColor}
            />
          ))}
        </div>
      </div>
      <ControlButton
        id="width-button"
        variant="glass"
        class={cx(
          "width-button w-16 min-w-16 px-3 max-tight:w-[58px]",
          "max-tight:min-w-[58px] max-tight:px-1.5",
          TOOLBAR_CONTROL_TEXT
        )}
        data-width-value={String(currentWidth.value)}
        aria-label={`stroke width: ${currentWidth.label}`}
        aria-keyshortcuts="W"
        title={`stroke width: ${currentWidth.label}; click or press W for ${nextWidth.label}`}
        onClick={(event) => {
          onCycleWidth();
          event.currentTarget.blur();
        }}
      >
        {currentWidth.label}
      </ControlButton>
      <div
        class={cx(
          "history-controls h-9 w-22 items-center max-compact:hidden",
          // One display utility only: `hidden` and `inline-flex` are the same
          // family, so Tailwind's sort order would decide the winner.
          state.toolbar.showHistoryControls ? "inline-flex" : "hidden"
        )}
        role="group"
        aria-label="history"
      >
        <ControlButton
          id="undo-button"
          variant="glass"
          class={cx(
            "history-button min-w-0 flex-1 p-0.5 hover:z-1 focus-visible:z-1",
            TOOLBAR_CONTROL_TEXT
          )}
          disabled={!canUndo(state)}
          onClick={onUndo}
        >
          undo
        </ControlButton>
        <ControlButton
          id="redo-button"
          variant="glass"
          class={cx(
            "history-button min-w-0 flex-1 p-0.5 hover:z-1 focus-visible:z-1",
            TOOLBAR_CONTROL_TEXT
          )}
          disabled={!canRedo(state)}
          onClick={onRedo}
        >
          redo
        </ControlButton>
      </div>
      <div
        class="zoom-controls inline-flex h-9 w-14 flex-none items-center
          overflow-hidden rounded-control max-compact:hidden"
        role="group"
        aria-label="zoom"
      >
        <ZoomButton
          id="zoom-out-button"
          label="zoom out"
          disabled={!canZoomOut(state)}
          onActivate={onZoomOut}
        >
          −
        </ZoomButton>
        <ZoomButton
          id="zoom-in-button"
          label="zoom in"
          disabled={!canZoomIn(state)}
          onActivate={onZoomIn}
        >
          +
        </ZoomButton>
      </div>
      <DocumentSummary state={state} />
      <StatusMessage state={state} />
      <ControlButton
        id="export-button"
        class={cx(
          "export-button ml-auto min-w-23 flex-none px-3",
          "max-compact:h-[38px] max-compact:min-w-[70px] max-compact:px-2",
          "max-tight:h-[34px] max-tight:min-w-[58px] max-tight:px-1.5",
          TOOLBAR_CONTROL_TEXT
        )}
        variant="accent"
        disabled={!canExport(state)}
        title="export PDF"
        onClick={onExport}
      >
        export
      </ControlButton>
    </header>
  );
}

interface ZoomButtonProps {
  id: string;
  label: string;
  disabled: boolean;
  onActivate: () => void;
  children: ComponentChildren;
}

function ZoomButton({
  id,
  label,
  disabled,
  onActivate,
  children,
}: ZoomButtonProps) {
  return (
    <ControlButton
      id={id}
      variant="glass"
      class={cx(
        "zoom-button h-[34px] w-7 min-w-0 rounded-none p-0",
        "hover:z-1 focus-visible:z-1",
        TOOLBAR_CONTROL_TEXT
      )}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        onActivate();
        event.currentTarget.blur();
      }}
    >
      {children}
    </ControlButton>
  );
}

function StatusMessage({ state }: Pick<AppShellProps, "state">) {
  // The chip is only painted for messages the rest of the toolbar does not
  // already say: with a document open the summary covers it, and the idle
  // placeholder ("no PDF loaded") repeats what the empty viewport shows. That
  // leaves the transient messages — loading, load failures, and the prompts to
  // pick a file. It always stays in the DOM so `aria-live` still announces
  // every change.
  const isRedundant = hasDocument(state) || state.status.isMuted;

  return (
    <div
      id="status"
      class={cx(
        "status max-compact:hidden",
        isRedundant
          ? "sr-only"
          : "border-border-status bg-surface-muted text-text-muted ml-auto inline-flex h-9 items-center rounded-control border px-[9px] text-xs leading-none whitespace-nowrap"
      )}
      role="status"
      aria-live="polite"
    >
      {state.status.message}
    </div>
  );
}

function DocumentSummary({ state }: Pick<AppShellProps, "state">) {
  const { document } = state;

  if (document.status !== "ready") {
    return null;
  }

  const { annotationCount } = state.history;
  const countLabel = `${document.annotatablePageCount}/${document.totalPageCount} pages | ${annotationCount} annotation${
    annotationCount === 1 ? "" : "s"
  }`;

  return (
    <div
      class="document-summary ml-auto grid h-9 content-center min-w-0
        max-w-[min(320px,24vw)] gap-0.5
        leading-[1.2] max-compact:ml-0 max-compact:flex-[1_1_72px]
        max-compact:max-w-24 summary:max-compact:basis-40
        summary:max-compact:max-w-45 max-tight:basis-14 max-tight:max-w-[70px]"
      id="document-summary"
    >
      <span
        id="document-name"
        class="document-name text-text-primary block overflow-hidden text-[13px]
          font-[650] whitespace-nowrap
          [mask-image:linear-gradient(90deg,#000_calc(100%-44px),transparent)]
          max-compact:text-[12px] max-compact:text-ellipsis
          max-compact:[mask-image:none] summary:max-compact:text-[13px]"
        title={document.fileName}
      >
        {document.fileName}
      </span>
      <span
        id="document-count"
        class="document-count text-text-toolbar-detail block overflow-hidden
          text-[12px]/[1.2] text-ellipsis whitespace-nowrap
          max-compact:hidden summary:max-compact:block"
      >
        {countLabel}
      </span>
    </div>
  );
}
