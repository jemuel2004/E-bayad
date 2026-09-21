/**
 * Shared body lock for stacked/portaled modals.
 * Nested dialogs must not clear the lock until the last one closes.
 * Escape closes only the topmost dialog.
 */

type EscapeHandler = () => void;

let lockCount = 0;
let savedOverflow: string | null = null;
const escapeStack: EscapeHandler[] = [];
let keyListenerAttached = false;

function handleGlobalKeyDown(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  if (escapeStack.length === 0) return;
  event.preventDefault();
  event.stopPropagation();
  const top = escapeStack[escapeStack.length - 1];
  top();
}

export function acquireModalLock(onEscape?: EscapeHandler): void {
  if (lockCount === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.dataset.modalOpen = "true";
  }
  lockCount += 1;
  if (onEscape) escapeStack.push(onEscape);
  if (!keyListenerAttached) {
    document.addEventListener("keydown", handleGlobalKeyDown, true);
    keyListenerAttached = true;
  }
}

export function releaseModalLock(onEscape?: EscapeHandler): void {
  if (onEscape) {
    const idx = escapeStack.lastIndexOf(onEscape);
    if (idx !== -1) escapeStack.splice(idx, 1);
  }
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.body.style.overflow = savedOverflow ?? "";
    savedOverflow = null;
    delete document.body.dataset.modalOpen;
    escapeStack.length = 0;
    if (keyListenerAttached) {
      document.removeEventListener("keydown", handleGlobalKeyDown, true);
      keyListenerAttached = false;
    }
  }
}

/** True when this escape handler is currently the topmost modal. */
export function isTopModal(onEscape: EscapeHandler): boolean {
  return escapeStack[escapeStack.length - 1] === onEscape;
}
