'use client';

import { useEffect, useRef } from 'react';

/** One shared tooltip for any element with a data-tip attribute (heatmap cells, stacked bars). */
export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tip = ref.current!;
    const move = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-tip]') as HTMLElement | null;
      if (!el) {
        tip.hidden = true;
        return;
      }
      tip.textContent = el.dataset.tip ?? '';
      tip.hidden = false;
      const { offsetWidth: w, offsetHeight: h } = tip;
      tip.style.left = `${Math.min(window.innerWidth - w - 8, Math.max(8, e.clientX - w / 2))}px`;
      tip.style.top = `${Math.max(8, e.clientY - h - 14)}px`;
    };
    document.addEventListener('pointermove', move);
    return () => document.removeEventListener('pointermove', move);
  }, []);
  return <div ref={ref} className="tip" role="tooltip" hidden />;
}
