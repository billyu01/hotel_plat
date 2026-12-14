import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * 弹层统一行为：焦点进入、Tab 循环、Esc 关闭、关闭后归还焦点、锁定页面滚动。
 */
export function useFocusTrap(
  open: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const container = containerRef.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const isTopmost = (): boolean => {
      if (!container) return false;
      const layers = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'));
      return layers[layers.length - 1] === container;
    };

    const focusTarget = (): void => {
      if (!container || !isTopmost()) return;
      const preferred = container.querySelector<HTMLElement>('[data-autofocus]');
      const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      const target = preferred ?? focusable[0] ?? container;
      target.focus();
    };
    const frame = window.requestAnimationFrame(focusTarget);

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!isTopmost()) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !container) return;
      const nodes = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (node) => node.offsetParent !== null || node === document.activeElement,
      );
      if (nodes.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open, containerRef]);
}
