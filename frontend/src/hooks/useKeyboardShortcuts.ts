import { useEffect } from 'react';

export interface ShortcutBinding {
  key: string;
  metaOrCtrl?: boolean;
  allowInInput?: boolean;
  handler: (event: KeyboardEvent) => void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useKeyboardShortcuts(bindings: ShortcutBinding[]): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      for (const b of bindings) {
        const keyMatch = event.key.toLowerCase() === b.key.toLowerCase();
        if (!keyMatch) continue;
        if (b.metaOrCtrl && !(event.metaKey || event.ctrlKey)) continue;
        if (!b.metaOrCtrl && (event.metaKey || event.ctrlKey || event.altKey)) continue;
        if (!b.allowInInput && isEditableElement(event.target)) continue;
        b.handler(event);
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bindings]);
}
