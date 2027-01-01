// Functions below are serialized into the browser. Keep them self-contained.
export function simulate({ noStorage, noWebGL }) {
  if (noStorage) {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        configurable: true, get() { throw new DOMException('Storage disabled for test', 'SecurityError'); }
      });
    }
  }
  if (noWebGL) {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(kind, ...rest) {
      return /^(experimental-)?webgl2?$/i.test(kind) ? null : original.call(this, kind, ...rest);
    };
  }
}

export function inspect() {
  const issues = [];
  const add = (level, code, message) => issues.push({ level, code, message });
  const label = el => (el.id ? '#' + el.id : el.getAttribute('aria-label') ||
    el.getAttribute('alt') || el.innerText?.trim() || el.localName).slice(0, 60);
  const visible = el => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.visibility === 'visible' &&
      style.opacity !== '0' && !el.closest('[hidden],[inert]');
  };
  const root = document.scrollingElement || document.documentElement;
  const dx = root.scrollWidth - innerWidth;
  const dy = root.scrollHeight - innerHeight;
  if (dx > 1) add('error', 'OVERFLOW_X', 'Page extends ' + dx + ' px past the right edge.');
  if (dy > 2) add('warning', 'SCROLL_Y', 'Page needs ' + dy + ' px of vertical scrolling.');
  for (const img of document.images) {
    if (!img.complete) add('warning', 'IMAGE_PENDING', label(img) + ' is still loading.');
    else if (!img.naturalWidth && (img.hasAttribute('src') || img.currentSrc))
      add('error', 'BROKEN_IMAGE', label(img) + ' did not decode.');
  }
  const query = 'button, a[href], [role="button"], input:not([type="hidden"]), select, textarea';
  let controls = 0;
  for (const el of document.querySelectorAll(query)) {
    if (!visible(el) || el.matches(':disabled,[aria-disabled="true"]')) continue;
    if (el.closest('dialog:not([open])')) continue;
    const modal = document.querySelector('dialog:modal');
    if (modal && !modal.contains(el)) continue;
    controls++;
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) {
      add('warning', 'OUTSIDE', label(el) + ' extends outside the viewport.');
    } else {
      const hit = document.elementFromPoint(x, y);
      if (!hit || !el.contains(hit))
        add('warning', 'OBSCURED', label(el) + ' center hits ' + (hit ? label(hit) : 'nothing') + '.');
    }
    if (Math.min(r.width, r.height) < 24)
      add('warning', 'SMALL_TARGET', label(el) + ' measures ' + Math.round(r.width) + ' × ' + Math.round(r.height) + ' px.');
  }
  if (document.body && !document.body.innerText.trim() &&
      ![...document.querySelectorAll('canvas,svg,img,video,iframe')].some(visible) && !controls)
    add('warning', 'EMPTY_VIEW', 'No visible text, controls or media detected.');
  return { issues, controls, images: document.images.length };
}
