import { useSyncStatus } from '../data/hooks';

/** A small line that says whether changes are saved to the server. */
export function SyncMark() {
  const { state, pendingCount } = useSyncStatus();
  let text = 'Saved';
  if (state === 'syncing') text = 'Saving';
  else if (state === 'offline') text = pendingCount ? `Offline. ${pendingCount} change${pendingCount === 1 ? '' : 's'} kept on this device` : 'Offline';
  else if (state === 'error') text = 'Could not save. Will try again';
  else if (pendingCount) text = 'Saving';
  return <span className="cap sync-mark">{text}</span>;
}
