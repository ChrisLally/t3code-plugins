import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Mobile collapse unmounts T3's footer. The actions render into one element that moves between the
 * footer and a hidden spot in the same form, so an open dialog and its callbacks survive.
 */
function createActionsElement() {
  const element = document.createElement("div");
  element.className = "contents";
  let parking: HTMLElement | null = null;
  return {
    element,
    park(spot: HTMLElement | null) {
      if (!spot) return;
      parking = spot;
      // The footer may already hold the element when the actions mount again.
      if (!element.isConnected) spot.append(element);
      return () => {
        parking = null;
      };
    },
    place(spot: HTMLElement | null) {
      if (!spot) return;
      spot.append(element);
      // Runs before React removes the footer, so the element never leaves the document.
      return () => parking?.append(element);
    },
  };
}

// Waits for the commit that places the element, so plugins can measure and focus on mount.
function ActionsPortal({ element, children }: { element: HTMLElement; children: ReactNode }) {
  const [placed, setPlaced] = useState(false);
  // oxlint-disable-next-line react/set-state-in-effect, t3code/no-unreasoned-state-sync -- the footer ref attaches after this subtree's layout effects
  useLayoutEffect(() => setPlaced(true), []);
  return placed && createPortal(children, element);
}

/** `mounted` must stay rendered while the footer that holds `host` comes and goes. */
export function usePluginComposerActions(actions: ReactNode) {
  const [{ element, park, place }] = useState(createActionsElement);
  return {
    mounted: (
      <>
        <div hidden ref={park} />
        <ActionsPortal element={element}>{actions}</ActionsPortal>
      </>
    ),
    host: <div className="contents" ref={place} />,
  };
}
