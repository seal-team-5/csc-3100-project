// Hook that works out how many grid items fit on one page.
import { useLayoutEffect, useState } from 'react';

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * How many cards to show per page so every page fills the grid: a whole number
 * of rows, with as many columns as currently fit the width, and as many rows as
 * fit the screen height (between 2 and 4). Recalculates on resize or rotation.
 */
export function useGridPageSize(grid: HTMLElement | null, fallback = 12) {
  const [size, setSize] = useState(fallback);

  useLayoutEffect(() => {
    if (!grid) return;

    const measure = () => {
      const styles = getComputedStyle(grid);
      const columns = Math.max(
        1,
        styles.gridTemplateColumns.split(' ').filter(Boolean).length
      );
      const gap = parseFloat(styles.rowGap) || 16;
      const card = grid.firstElementChild as HTMLElement | null;
      const rowHeight = (card?.getBoundingClientRect().height || 260) + gap;
      const rows = clamp(Math.floor(window.innerHeight / rowHeight), 2, 4);
      setSize(columns * rows);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [grid]);

  return size;
}
