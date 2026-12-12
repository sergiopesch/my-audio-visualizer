import { useEffect, useLayoutEffect, useRef } from "react";
import { SCENES, type SceneId } from "@/lib/visualizer/types";

interface Shortcuts {
  enabled: boolean;
  editing: boolean;
  canUndoEdit: boolean;
  onHistory: (type: "undo" | "redo") => void;
  onToggleEditor: () => void;
  onPlayback: () => void;
  onFullscreen: () => void;
  onSnapshot: () => void;
  onExport: () => void;
  onScene: (scene: SceneId) => void;
  onPaste: (url: string) => void;
}

function isEditingText(target: EventTarget | null) {
  return target instanceof Element &&
    target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;

  return Boolean(
    target.closest(
      [
        "a[href]",
        "button",
        "input",
        "select",
        "summary",
        "textarea",
        '[contenteditable]:not([contenteditable="false"])',
        '[role="button"]',
        '[role="checkbox"]',
        '[role="link"]',
        '[role="menuitem"]',
        '[role="option"]',
        '[role="radio"]',
        '[role="slider"]',
        '[role="spinbutton"]',
        '[role="switch"]',
        '[role="tab"]',
        '[role="textbox"]',
        '[tabindex]:not([tabindex="-1"])',
      ].join(","),
    ),
  );
}

/** Keep one listener pair while the playhead and the selected cue change. */
export function useStudioShortcuts(actions: Shortcuts) {
  const latestRef = useRef(actions);
  useLayoutEffect(() => {
    latestRef.current = actions;
  });

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const current = latestRef.current;
      if (!current.enabled || event.defaultPrevented || event.altKey || event.repeat ||
        event.isComposing || isEditingText(event.target)) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (current.canUndoEdit && key === "z") {
          event.preventDefault();
          current.onHistory(event.shiftKey ? "redo" : "undo");
        }
        return;
      }
      if (event.shiftKey) return;
      if (key === "q" || (current.editing && key === "escape")) {
        if (!document.fullscreenElement) current.onToggleEditor();
        return;
      }
      if (event.code === "Space") {
        if (isInteractiveTarget(event.target)) return;
        event.preventDefault();
        current.onPlayback();
        return;
      }
      const command = key === "f" ? current.onFullscreen
        : key === "s" ? current.onSnapshot
        : key === "e" ? current.onExport : undefined;
      if (command) {
        event.preventDefault();
        command();
        return;
      }
      const scene = SCENES[Number(key) - 1];
      if (scene) current.onScene(scene.id);
    };

    const handlePaste = (event: ClipboardEvent) => {
      if (!latestRef.current.enabled || event.defaultPrevented || document.fullscreenElement ||
        isEditingText(event.target)) return;
      const text = event.clipboardData?.getData("text/plain").trim();
      if (!text || !/^https?:\/\/\S+$/i.test(text)) return;
      // Pasting fills the input. Only an explicit submission contacts the host.
      event.preventDefault();
      latestRef.current.onPaste(text);
    };

    window.addEventListener("keydown", handleKey);
    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("paste", handlePaste);
    };
  }, []);
}
