import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';

/** Page offset from layout values, so a running zoom transform does not skew it. */
function pageOffset(el: HTMLElement): { top: number; left: number } {
  let top = 0;
  let left = 0;
  for (let node: HTMLElement | null = el; node; node = node.offsetParent as HTMLElement | null) {
    top += node.offsetTop;
    left += node.offsetLeft;
  }
  return { top, left };
}

/** Offset of `el` inside the scroller's content (scroll position does not change offsets). */
function offsetIn(el: HTMLElement, scroller: HTMLElement): { top: number; left: number } {
  const a = pageOffset(el);
  const b = pageOffset(scroller);
  return { top: a.top - b.top - scroller.clientTop, left: a.left - b.left - scroller.clientLeft };
}

/** When the map is bigger than the stage (phones), scroll it so the active player and every glowing tile sit in the middle. */
export function useFollow(ref: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const board = ref.current;
    const scroller = board?.closest<HTMLElement>('.area-stage');
    if (!board || !scroller) return;
    const follow = () => {
      if (
        scroller.scrollHeight <= scroller.clientHeight &&
        scroller.scrollWidth <= scroller.clientWidth
      ) {
        return;
      }
      const marks = [...board.querySelectorAll<HTMLElement>('.tile-here, .cell-go, .fog-go')];
      if (marks.length === 0) return;
      const boxes = marks.map((m) => ({
        ...offsetIn(m, scroller),
        w: m.offsetWidth,
        h: m.offsetHeight,
      }));
      const top = Math.min(...boxes.map((x) => x.top));
      const bottom = Math.max(...boxes.map((x) => x.top + x.h));
      const left = Math.min(...boxes.map((x) => x.left));
      const right = Math.max(...boxes.map((x) => x.left + x.w));
      scroller.scrollTo({
        top: (top + bottom) / 2 - scroller.clientHeight / 2,
        left: (left + right) / 2 - scroller.clientWidth / 2,
      });
    };
    follow();
    // the stage changes size when the story or tray grows, or the phone turns: follow again
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(follow);
    watch.observe(scroller);
    // the board resizes after the stage (its size comes from the stage's), so watch it too
    const grid = board.querySelector('.board');
    if (grid) watch.observe(grid);
    return () => watch.disconnect();
  }, [key]);
}
