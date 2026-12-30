/**
 * Fork: move a menu or submenu up when its bottom passes the window's bottom
 * edge, never above the top edge. Usable as a React ref callback.
 */
export function fitToViewport(el: HTMLElement | null): void {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const shift = Math.min(rect.bottom - (window.innerHeight - 8), rect.top - 8);
  if (shift > 0) el.style.top = `${parseFloat(getComputedStyle(el).top) - shift}px`;
}
