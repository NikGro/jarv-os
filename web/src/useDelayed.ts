import { useEffect, useState } from 'react';

/** So lange wartet eine Suche nach dem letzten Zeichen, bevor sie nachfragt. */
const SEARCH_DELAY = 300;

/** Der Wert, sobald er sich einen Moment nicht mehr geändert hat. */
export function useDelayed(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, SEARCH_DELAY);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return settled;
}
