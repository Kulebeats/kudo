import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Add20Regular, Mic20Regular, MicPulse20Filled } from '@fluentui/react-icons';
import { dayLabel, parseQuickAdd, splitLines, type Parsed, type QuickToken, type TaskData } from '@kudo/shared';
import { addTasks } from '../data/actions';
import type { Kind, List } from '../data/hooks';
import { phraseToLines, useDictation } from '../lib/dictation';
import { Button, IconButton, Kbd, KindRing } from './index';

type Part = 'day' | 'time' | 'deadline' | 'evening' | 'repeat' | 'list';

const REPEAT_TEXT: Record<string, string> = {
  daily: 'Every day',
  weekdays: 'Every weekday',
  weekly: 'Every week',
  monthly: 'Every month',
  yearly: 'Every year',
};

/** Where each read part sits in the typed text, so it can be coloured behind the words. */
export function tokenRanges(draft: string, tokens: readonly QuickToken[]): { start: number; end: number; type: QuickToken['type'] }[] {
  const taken: { start: number; end: number; type: QuickToken['type'] }[] = [];
  for (const t of tokens) {
    const words = t.text.trim();
    if (!words) continue;
    const re = new RegExp(
      words
        .split(/\s+/)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+'),
      'gi',
    );
    for (let m = re.exec(draft); m; m = re.exec(draft)) {
      const start = m.index;
      const end = start + m[0].length;
      if (!taken.some((r) => start < r.end && end > r.start)) {
        taken.push({ start, end, type: t.type });
        break;
      }
    }
  }
  return taken.sort((a, b) => a.start - b.start);
}

export interface QuickAddProps {
  kinds: readonly Kind[];
  lists: readonly List[];
  today: string;
  /** Fields every new task gets here, such as the list of the screen it is added on. */
  defaults?: Partial<TaskData>;
  placeholder?: string;
  autoFocus?: boolean;
  onAdded?: () => void;
}

/**
 * One box. Lelo shows how it read the sentence, and each part is one tap to drop.
 * Enter adds; Shift+Enter starts a new line; several lines add one task each.
 */
export function QuickAdd({ kinds, lists, today, defaults = {}, placeholder, autoFocus, onAdded }: QuickAddProps) {
  const [draft, setDraft] = useState('');
  const [dropped, setDropped] = useState<ReadonlySet<Part>>(new Set());
  // undefined: as read; null: no kind; string: picked by tapping the kind part.
  const [kindPick, setKindPick] = useState<string | null | undefined>(undefined);
  const ref = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLDivElement>(null);
  const hintId = useId();

  // Each finished phrase goes on its own line, so several spoken tasks add one each.
  const voice = useDictation((phrase) => {
    const heard = phraseToLines(phrase);
    if (heard.length) setDraft((d) => [d.replace(/\s+$/, ''), ...heard].filter(Boolean).join('\n'));
  });

  const lines = useMemo(() => splitLines(draft), [draft]);
  const ctx = useMemo(() => ({ today, lists, kinds }), [today, lists, kinds]);
  const parsed: Parsed | null = lines.length === 1 ? parseQuickAdd(lines[0]!, ctx) : null;

  function fieldsFrom(p: Parsed, single: boolean): Partial<TaskData> & { title: string } {
    const drop = single ? dropped : new Set<Part>();
    const kindId = single && kindPick !== undefined ? kindPick : (p.kindId ?? defaults.kindId ?? null);
    return {
      ...defaults,
      // The rules allow 500 characters; a longer pasted line is cut rather than refused.
      title: p.title.slice(0, 500),
      kindId,
      day: drop.has('day') ? (defaults.day ?? null) : (p.day ?? defaults.day ?? null),
      time: drop.has('time') ? null : p.time,
      deadline: drop.has('deadline') ? null : p.deadline,
      evening: drop.has('evening') ? false : p.evening,
      repeat: drop.has('repeat') ? null : p.repeat,
      listId: drop.has('list') ? (defaults.listId ?? null) : (p.listId ?? defaults.listId ?? null),
    };
  }

  function reset() {
    setDraft('');
    setDropped(new Set());
    setKindPick(undefined);
  }

  async function submit() {
    const all = lines.map((l) => fieldsFrom(parseQuickAdd(l, ctx), lines.length === 1)).filter((f) => f.title.length > 0);
    if (!all.length) return;
    voice.stop();
    reset();
    await addTasks(all, kinds);
    ref.current?.focus();
    onAdded?.();
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
    if (e.key === 'Escape' && draft) {
      e.preventDefault();
      reset();
    }
  }

  const drop = (part: Part) => setDropped(new Set(dropped).add(part));
  const f = parsed ? fieldsFrom(parsed, true) : null;
  const kind = f?.kindId ? kinds.find((k) => k.id === f.kindId) : undefined;
  const list = f?.listId ? lists.find((l) => l.id === f.listId) : undefined;

  // The colours behind the words: only for one line, and only for parts still kept.
  const shown = parsed
    ? tokenRanges(
        draft,
        parsed.tokens.filter((t) => (t.type === 'kind' ? kindPick === undefined : !dropped.has(t.type as Part))),
      )
    : [];
  const kindColour = kind?.colour;
  const marks: ReactNode[] = [];
  let at = 0;
  for (const r of shown) {
    if (r.start > at) marks.push(draft.slice(at, r.start));
    marks.push(
      <mark
        key={r.start}
        className={`tok tok-${r.type}`}
        style={r.type === 'kind' && kindColour ? ({ '--tok': `var(--${kindColour})` } as CSSProperties) : undefined}
      >
        {draft.slice(r.start, r.end)}
      </mark>,
    );
    at = r.end;
  }
  marks.push(`${draft.slice(at)}\u200b`);

  function cycleKind() {
    const order = [...kinds.map((k) => k.id), null];
    const at = order.indexOf(f?.kindId ?? null);
    setKindPick(order[(at + 1) % order.length] ?? null);
  }

  return (
    <div>
      <div className="qa">
        <Add20Regular />
        <label className="sr-only" htmlFor={`${hintId}-input`}>
          Add a task
        </label>
        <div className="qa-field">
          <div className="qa-mirror" ref={mirror} aria-hidden="true">
            {shown.length ? marks : null}
          </div>
          <textarea
            id={`${hintId}-input`}
            ref={ref}
            rows={1}
            value={draft}
            autoFocus={autoFocus}
            autoComplete="off"
            enterKeyHint="done"
            aria-describedby={draft ? hintId : undefined}
            placeholder={placeholder ?? 'Add a task, for example “call bank fri 3pm” or “pay school fees by thu”'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            onScroll={(e) => {
              if (mirror.current) mirror.current.scrollTop = e.currentTarget.scrollTop;
            }}
          />
        </div>
        {voice.supported && (
          <IconButton
            label={voice.listening ? 'Stop listening' : 'Speak tasks'}
            aria-pressed={voice.listening}
            className={voice.listening ? 'mic on' : 'mic'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={voice.toggle}
          >
            {voice.listening ? <MicPulse20Filled /> : <Mic20Regular />}
          </IconButton>
        )}
        {draft.trim() ? (
          <Button variant="primary" onClick={() => void submit()}>
            {lines.length > 1 ? `Add ${lines.length}` : 'Add'}
          </Button>
        ) : (
          <span className="desktop-only">
            <Kbd>Enter</Kbd>
          </span>
        )}
      </div>
      {voice.listening && (
        <p className="readas cap heard" aria-live="polite">
          {voice.interim ? `“${voice.interim}”` : 'Listening. Say “next task” between tasks, then tap the mic to stop.'}
        </p>
      )}
      {voice.error && (
        <p className="readas cap field-error" role="alert">
          {voice.error}
        </p>
      )}
      {f && parsed?.title && (
        <div className="readas" id={hintId}>
          <span className="cap">Read as</span>
          <button type="button" className={kind ? 'chip' : 'chip ask'} onClick={cycleKind} aria-label={`Kind: ${kind?.name ?? 'none'}. Change`}>
            <KindRing token={kind?.colour ?? 'text3'} />
            {kind?.name ?? 'Kind?'}
          </button>
          {f.day && !dropped.has('day') && parsed.day && <Chip label={dayLabel(f.day, today)} onDrop={() => drop('day')} what="day" />}
          {f.evening && <Chip label="This evening" onDrop={() => drop('evening')} what="evening" />}
          {f.time && <Chip label={f.time} onDrop={() => drop('time')} what="time" num />}
          {f.deadline && <Chip label={`by ${dayLabel(f.deadline, today)}`} onDrop={() => drop('deadline')} what="deadline" due />}
          {f.repeat && <Chip label={REPEAT_TEXT[f.repeat] ?? f.repeat} onDrop={() => drop('repeat')} what="repeat" />}
          {list && parsed.listId && <Chip label={list.name} onDrop={() => drop('list')} what="list" />}
          <span className="cap">Tap a part to drop it.</span>
        </div>
      )}
      {lines.length > 1 && (
        <p className="readas cap" id={hintId}>
          Adds {lines.length} tasks, one per line.
        </p>
      )}
    </div>
  );
}

function Chip({ label, onDrop, what, due, num }: { label: string; onDrop: () => void; what: string; due?: boolean; num?: boolean }) {
  return (
    <button type="button" className={`chip${due ? ' due' : ''}${num ? ' num' : ''}`} onClick={onDrop} aria-label={`${label}. Drop the ${what}`}>
      {label}
    </button>
  );
}
