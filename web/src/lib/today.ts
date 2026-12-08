import { useEffect, useState } from 'react';
import { toYmd } from '@kudo/shared';

/** Today's date on this device, updating itself just after midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => toYmd(new Date()));
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const t = setTimeout(() => setToday(toYmd(new Date())), midnight.getTime() - now.getTime());
    const check = () => setToday(toYmd(new Date()));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [today]);
  return today;
}
