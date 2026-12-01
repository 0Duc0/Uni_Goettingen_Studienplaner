import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "details > summary:first-of-type",
  "[tabindex]",
].join(",");

const overlays: HTMLElement[] = [];
let previousBodyOverflow = "";

export function useOverlayA11y(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  closeOnEscape: boolean,
  initialFocusRef?: RefObject<HTMLElement | null>,
) {
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const container = containerRef.current;
    if (!container) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => !element.matches(":disabled")
          && (!element.hasAttribute("tabindex") || element.tabIndex >= 0)
          && element.getClientRects().length > 0
          && getComputedStyle(element).visibility === "visible",
      );
    const isTop = () => overlays[overlays.length - 1] === container;

    if (overlays.length === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    overlays.push(container);

    const animationFrame = window.requestAnimationFrame(() => {
      if (isTop() && !container.contains(document.activeElement)) {
        (initialFocusRef?.current ?? focusables()[0] ?? container).focus();
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTop() || event.defaultPrevented) return;
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        closeRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const active = document.activeElement;
      const boundary = event.shiftKey ? items[0] : items[items.length - 1];
      if (!container.contains(active) || active === container || active === boundary) {
        event.preventDefault();
        (event.shiftKey ? items[items.length - 1] : items[0])?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(animationFrame);
      document.removeEventListener("keydown", handleKeyDown);
      const wasTop = isTop();
      overlays.splice(overlays.indexOf(container), 1);
      const remainingOverlay = overlays[overlays.length - 1];
      if (!remainingOverlay) document.body.style.overflow = previousBodyOverflow;
      if (wasTop) {
        if (previouslyFocused?.isConnected && (!remainingOverlay || remainingOverlay.contains(previouslyFocused))) {
          previouslyFocused.focus();
        } else {
          remainingOverlay?.focus();
        }
      }
    };
  }, [closeOnEscape, containerRef, initialFocusRef, open]);
}

