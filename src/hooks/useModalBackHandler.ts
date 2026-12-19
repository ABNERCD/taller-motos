import { useEffect, useRef } from 'react';

interface ModalStackEntry {
  id: string;
  close: () => void;
}

const modalStack: ModalStackEntry[] = [];
let ignorePopCount = 0;
let listenersAttached = false;

function ensureGlobalListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('popstate', () => {
    if (ignorePopCount > 0) {
      ignorePopCount--;
      return;
    }
    const top = modalStack.pop();
    if (top) {
      top.close();
    }
  });

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && modalStack.length > 0) {
      const top = modalStack[modalStack.length - 1];
      if (top) {
        e.preventDefault();
        top.close();
      }
    }
  });
}

let modalSeq = 0;

/**
 * Intercepta el gesto o botón físico "Atrás" en Android (popstate) y la tecla Escape en Laptop
 * para cerrar únicamente el modal/escáner superior sin salirse de la aplicación PWA.
 */
export function useModalBackHandler(isOpen: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    ensureGlobalListeners();

    const id = `deus-modal-${++modalSeq}`;
    const entry: ModalStackEntry = {
      id,
      close: () => closeRef.current()
    };

    modalStack.push(entry);
    try {
      window.history.pushState({ deusModalId: id }, '');
    } catch {
      // Ignorar en entornos restringidos
    }

    return () => {
      const idx = modalStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        modalStack.splice(idx, 1);
        ignorePopCount++;
        try {
          window.history.back();
        } catch {
          ignorePopCount = Math.max(0, ignorePopCount - 1);
        }
      }
    };
  }, [isOpen]);
}

/**
 * Vibración háptica sutil para dispositivos Android (no-op seguro en iOS/PC).
 */
export function hapticTap(pattern: number | number[] = 16): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignorar si está desactivado por ahorro de batería
  }
}
