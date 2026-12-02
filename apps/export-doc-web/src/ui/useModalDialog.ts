import { useEffect, useRef, type RefObject } from "react";
import { isComposingKey } from "./keyboardEvent.ts";

const inertBranchStates = new WeakMap<HTMLElement, { count: number; previousInert: boolean }>();
const focusableSelector = 'button, [href], input, select, textarea, [tabindex], summary, [contenteditable="true"]';

function isFocusable(element: HTMLElement) {
  return element.tabIndex >= 0 && !element.matches(":disabled") &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden";
}

type ModalDialogOptions = {
  active?: boolean;
  canClose?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
};

/**
 * Keeps keyboard focus inside a dialog and restores focus to the invoking
 * control when the dialog closes.  Business dialogs should use this hook
 * instead of implementing slightly different Escape/Tab behaviour locally.
 */
export function useModalDialog<T extends HTMLElement = HTMLDivElement>(
  onClose: () => void,
  options: ModalDialogOptions = {},
) {
  const { active = true, canClose = true, initialFocusRef } = options;
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(canClose);
  const initialFocusRefRef = useRef(initialFocusRef);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    canCloseRef.current = canClose;
    initialFocusRefRef.current = initialFocusRef;
  }, [canClose, initialFocusRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!active || !dialog) {
      return undefined;
    }

    const previousTabIndex = dialog.getAttribute("tabindex");
    if (previousTabIndex === null) dialog.tabIndex = -1;

    const previouslyFocusedElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const restoreInertBranches = setBackgroundBranchesInert(dialogRef.current);
    const focusInitialElement = window.requestAnimationFrame(() => {
      if (document.activeElement !== dialog && dialog.contains(document.activeElement)) return;
      const preferred = initialFocusRefRef.current?.current;
      if (preferred && dialog.contains(preferred) && isFocusable(preferred)) {
        preferred.focus();
        return;
      }

      (getFocusableElements()[0] ?? dialog).focus();
    });

    function getFocusableElements() {
      return Array.from(dialog?.querySelectorAll<HTMLElement>(focusableSelector) ?? []).filter(isFocusable);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || isComposingKey(event)) return;
      const activeElement = document.activeElement;
      // A confirmation dialog may be opened from inside this dialog.  Only
      // the topmost dialog that owns focus should consume Escape/Tab; this
      // keeps a parent dialog from closing or cycling focus underneath it.
      if (!(activeElement instanceof Element) ||
        activeElement.closest('[role="dialog"], [role="alertdialog"], dialog') !== dialog) {
        return;
      }

      if (event.key === "Escape") {
        if (!canCloseRef.current) {
          return;
        }
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusable = getFocusableElements();
      if (focusable.length === 0) {
        event.preventDefault();
        dialog?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (activeElement === first || activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || activeElement === dialog)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusInitialElement);
      window.removeEventListener("keydown", handleKeyDown);
      restoreInertBranches();
      if (previousTabIndex === null) dialog.removeAttribute("tabindex");
      previouslyFocusedElement?.focus();
    };
  }, [active]);

  return dialogRef;
}

function setBackgroundBranchesInert(dialog: HTMLElement | null) {
  const inertElements: HTMLElement[] = [];
  let activeBranch = dialog;
  while (activeBranch && activeBranch !== document.body) {
    const parent = activeBranch.parentElement;
    if (!parent) break;
    for (const sibling of Array.from(parent.children)) {
      if (sibling === activeBranch || !(sibling instanceof HTMLElement)) continue;
      const existingState = inertBranchStates.get(sibling);
      if (existingState) {
        existingState.count += 1;
      } else {
        inertBranchStates.set(sibling, { count: 1, previousInert: sibling.inert });
      }
      sibling.inert = true;
      inertElements.push(sibling);
    }
    activeBranch = parent;
  }

  return () => {
    for (const element of inertElements.reverse()) {
      const state = inertBranchStates.get(element);
      if (!state) continue;
      state.count -= 1;
      if (state.count <= 0) {
        element.inert = state.previousInert;
        inertBranchStates.delete(element);
      } else {
        element.inert = true;
      }
    }
  };
}
