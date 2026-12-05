import { useEffect, useRef } from 'react';
import { historyStepOf } from '../lib/links';

/** The kinds of `<input>` that take no text: Ctrl/⌘ + ← / → moves no caret in them. */
const NO_TEXT_INPUTS: ReadonlySet<string> = new Set(['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']);

/** Whether a key press goes to a field the reader types in: a text box, a text area or an editable element. */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !NO_TEXT_INPUTS.has(target.type);
}

/**
 * Back and forward through the places of the code with the keys
 * (historyStepOf: Ctrl/⌘ + ← / →, Alt + ← / →), wherever the focus is on
 * the page while the reader is shown (following a name into another file
 * drops it): never the browser's own back. The window hears the key first
 * (the capture phase), so no handler of the page can keep it from the
 * history and leave it to the browser.
 */
export function useHistoryKeys(onStep: (by: -1 | 1) => void): void {
  const latest = useRef(onStep);
  useEffect(() => {
    latest.current = onStep;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const by = historyStepOf(event, typingIn(event.target));
      if (by === undefined) return;
      event.preventDefault();
      latest.current(by);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
}
