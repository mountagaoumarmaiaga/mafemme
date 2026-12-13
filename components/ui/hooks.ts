'use client';
import { useEffect, useState } from 'react';
import gsap from 'gsap';

/**
 * Évalue une condition à chaque image (hors React) et ne déclenche un
 * re-rendu que lorsque sa valeur change.
 */
export function useFilmCondition<T extends string | number | boolean>(fn: () => T): T {
  const [value, setValue] = useState<T>(() => fn());
  useEffect(() => {
    let last = fn();
    setValue(last);
    const tick = () => {
      const v = fn();
      if (v !== last) {
        last = v;
        setValue(v);
      }
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}
