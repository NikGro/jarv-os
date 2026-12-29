export const FOLLOW_SIZE = 48;
export type GazeTarget = { x: number; y: number; caret?: boolean };
const listeners = new Set<(point: GazeTarget) => void>();

export function observeGaze(listener: (point: GazeTarget) => void) {
  const point = (event: PointerEvent) => {
    listener({ x: event.clientX, y: event.clientY });
  };
  const options = { passive: true, capture: true };
  window.addEventListener('pointerdown', point, options);
  window.addEventListener('pointermove', point, options);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('pointerdown', point, true);
    window.removeEventListener('pointermove', point, true);
  };
}

let measure: CanvasRenderingContext2D | undefined;
function lookAt(x: number, y: number) {
  for (const listener of listeners)
    listener({
      caret: true,
      x: 0.3 + 0.7 * Math.max(0, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
    });
}

/** Ein Textfeld liefert keine Cursor-Koordinaten. Den Zeilenumbruch dafür kurz nachbilden. */
export function followCaret(area: HTMLTextAreaElement) {
  if (!listeners.size || !area.clientWidth || !area.clientHeight) return;
  const style = getComputedStyle(area);
  // Einzeilige Eingaben ohne DOM-Änderung messen. Bei Umbruch bleibt der genaue Spiegel.
  if (
    area.clientHeight <= 40 &&
    area.selectionEnd === area.value.length &&
    area.selectionStart === area.selectionEnd &&
    style.direction === 'ltr' &&
    !/[\n\t]/.test(area.value)
  ) {
    measure ??= document.createElement('canvas').getContext('2d') ?? undefined;
    if (measure) {
      measure.font = style.fontSize + ' ' + style.fontFamily;
      const end = parseFloat(style.paddingLeft) + measure.measureText(area.value).width;
      if (end <= area.clientWidth) {
        lookAt(end / area.clientWidth, 0);
        return;
      }
    }
  }
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    visibility: 'hidden',
    pointerEvents: 'none',
    width: String(area.clientWidth) + 'px',
    boxSizing: 'border-box',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    padding: style.padding,
    tabSize: style.tabSize,
  });
  const index = area.selectionDirection === 'backward' ? area.selectionStart : area.selectionEnd;
  mirror.textContent = area.value.slice(0, index);
  const marker = document.createElement('span');
  marker.textContent = area.value.slice(index) || '\u200b';
  mirror.append(marker);
  document.body.append(mirror);
  const rect = marker.getClientRects()[0];
  const box = mirror.getBoundingClientRect();
  mirror.remove();
  if (!rect) return;
  // Neben dem Feld schaut das Wesen nach rechts. Die gesamte Zeile nutzt den Blickbereich.
  const x = (rect.left - box.left - area.scrollLeft) / area.clientWidth;
  const y =
    (rect.top + rect.height / 2 - box.top - area.scrollTop - area.clientHeight / 2) /
    Math.max(32, area.clientHeight / 2);
  lookAt(x, y);
}
