import type { Written } from './commands';

const half = (text: string, at: number) => /[\uDC00-\uDFFF]/.test(text[at] ?? '');
/** The part that differs between two texts, as a range in the first and what replaces it. */
export function change(was: string, now: string) {
  const most = Math.min(was.length, now.length);
  let from = 0;
  while (from < most && was[from] === now[from]) from++;
  // Two emoji can share their first half. Neither may be cut in two.
  if (from && (half(was, from) || half(now, from))) from--;
  let tail = 0;
  while (tail < most - from && was.at(-1 - tail) === now.at(-1 - tail)) tail++;
  if (tail && (half(was, was.length - tail) || half(now, now.length - tail))) tail--;
  return { from, to: was.length - tail, put: now.slice(from, now.length - tail) };
}
export const written = (el: HTMLTextAreaElement): Written => ({
  text: el.value,
  start: el.selectionStart,
  end: el.selectionEnd,
});

/** Replaces the part that differs, through the browser's own editing so its undo stays right. */
function replace(el: HTMLTextAreaElement, text: string) {
  const { from, to, put } = change(el.value, text);
  el.setSelectionRange(from, to);
  try {
    if (put) document.execCommand('insertText', false, put);
    else document.execCommand('delete');
  } catch {
    // Left to the second way below.
  }
  if (el.value === text) return true;
  const rest = change(el.value, text);
  el.setRangeText(rest.put, rest.from, rest.to, 'end');
  return false;
}
/**
 * Applies an edit the way typing does, so ⌘Z takes it back in one step. The page hears about it
 * through the usual input event.
 */
export function type(el: HTMLTextAreaElement, next: Written) {
  el.focus({ preventScroll: true });
  if (next.text !== el.value && !replace(el, next.text))
    el.dispatchEvent(new Event('input', { bubbles: true }));
  el.setSelectionRange(next.start, next.end);
}
/** Where the cursor belongs after the text changed around it: still at the same word. */
export function moved({ text, start, end }: Written, now: string): Written {
  const { from, to, put } = change(text, now);
  const move = (at: number) =>
    at <= from ? at : at >= to ? at + put.length - (to - from) : Math.min(at, from + put.length);
  return { text: now, start: move(start), end: move(end) };
}
/** Takes over a text that changed elsewhere, such as on another device, while someone writes here. */
export function follow(el: HTMLTextAreaElement, text: string) {
  const next = moved(written(el), text);
  replace(el, text);
  el.setSelectionRange(next.start, next.end);
}

/** One by one, because the short form is empty as soon as one of its parts is unusual. */
const copied = [
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-stretch',
  'font-kerning',
  'font-optical-sizing',
  'font-variation-settings',
  'font-feature-settings',
  'font-variant-numeric',
  'font-variant-ligatures',
  'letter-spacing',
  'line-height',
  'text-indent',
  'text-transform',
  'word-spacing',
  'tab-size',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'overflow-wrap',
  'word-break',
];
/** A textarea does not say where its cursor is drawn, so an invisible twin is asked instead. */
function twin<T>(el: HTMLTextAreaElement, at: number, use: (spot: HTMLElement) => T) {
  const copy = document.createElement('div');
  const style = getComputedStyle(el);
  for (const name of copied) copy.style.setProperty(name, style.getPropertyValue(name));
  Object.assign(copy.style, {
    position: 'absolute',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    boxSizing: 'border-box',
    left: `${el.offsetLeft + el.clientLeft}px`,
    top: `${el.offsetTop + el.clientTop - el.scrollTop}px`,
    // Without the scrollbar, which takes its room from the words.
    width: `${el.clientWidth}px`,
  });
  const spot = document.createElement('span');
  // The rest of the word decides where the line breaks.
  spot.textContent = /^\S*/.exec(el.value.slice(at, at + 60))?.[0] || '\u200b';
  copy.append(el.value.slice(0, at), spot);
  el.after(copy);
  try {
    return use(spot);
  } finally {
    copy.remove();
  }
}
/** Where a position in the text is drawn, measured from the corner of the element around it. */
export const spotOf = (el: HTMLTextAreaElement, at: number) =>
  twin(el, at, (spot) => {
    const copy = spot.parentElement as HTMLElement;
    const { top, left } = spot.getClientRects()[0] ?? { top: 0, left: 0 };
    const origin = copy.getBoundingClientRect();
    const line = Number.parseFloat(getComputedStyle(spot).lineHeight) || spot.offsetHeight;
    const y = copy.offsetTop + top - origin.top + (spot.offsetHeight - line) / 2;
    return { left: copy.offsetLeft + left - origin.left, top: y, height: line, screen: top + line };
  });
/** Scrolls until the line at a position stands above `limit`, counted from the top of the window. */
export function reveal(el: HTMLTextAreaElement, at: number, limit: number) {
  twin(el, at, (spot) => {
    if (spot.getBoundingClientRect().bottom <= limit) return;
    spot.style.scrollMarginBottom = `${window.innerHeight - limit}px`;
    spot.scrollIntoView?.({ block: 'nearest' });
  });
}
/** Brings a position into view and puts the cursor there. */
export function goTo(el: HTMLTextAreaElement, at: number) {
  el.focus({ preventScroll: true });
  el.setSelectionRange(at, at);
  const inner = spotOf(el, at).top - el.offsetTop;
  if (el.scrollHeight > el.clientHeight + 1) el.scrollTop += inner - el.clientHeight / 3;
  twin(el, at, (spot) => spot.scrollIntoView?.({ block: 'center' }));
}
