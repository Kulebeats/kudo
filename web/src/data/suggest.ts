import { fromYmd, suggestions, type Suggestion } from '@kudo/shared';
import { useEvents } from './calendar';
import { usePrefs, type Task } from './hooks';

/** Today's quiet suggestions, from the tasks and the calendars. Worked out on the device, once per day's start. */
export function useSuggestions(tasks: readonly Task[], today: string): Suggestion[] {
  const { events } = useEvents(today);
  const prefs = usePrefs();
  return suggestions({ tasks, events, today, prefs, now: fromYmd(today).getTime() });
}
