import { fromYmd, suggestions, type Suggestion } from '@kudo/shared';
import { useEvents } from './calendar';
import { useMailItems } from './mail';
import { usePrefs, type Task } from './hooks';

/** Today's quiet suggestions, from the tasks, the calendars and picked-out mail. Worked out on the device, once per day's start. */
export function useSuggestions(tasks: readonly Task[], today: string): Suggestion[] {
  const { events } = useEvents(today);
  const mail = useMailItems();
  const prefs = usePrefs();
  return suggestions({ tasks, events, mail, today, prefs, now: fromYmd(today).getTime() });
}
