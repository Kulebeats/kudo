import { useState } from 'react';
import { mailTask, SUGGEST_RULES, SUGGEST_RULE_TEXT, type Suggestion } from '@kudo/shared';
import { Button, EmptyState, LinkButton, Switch } from '../components';
import { acceptSuggestion, dismissSuggestion, setRule } from '../data/actions';
import { usePrefs, type Kind, type Task } from '../data/hooks';
import { useSuggestions } from '../data/suggest';
import { linkProps, openTask } from '../lib/router';

function title(s: Suggestion, today: string): string {
  switch (s.rule) {
    case 'bill':
    case 'delivery':
    case 'school':
    case 'travel':
      return mailTask(s.mail, today).title;
    case 'trip':
      return `Pack for ${s.event.title}`;
    case 'prep':
      return s.title;
    default:
      return s.task.title;
  }
}

function actions(s: Suggestion): { yes: string; alt?: string } {
  switch (s.rule) {
    case 'deadline':
      return { yes: 'Plan for today' };
    case 'stale':
      return { yes: 'Do today', alt: 'Move to backlog' };
    case 'repeat':
      return { yes: 'Make it repeat' };
    case 'trip':
    case 'travel':
      return { yes: 'Add packing list' };
    case 'prep':
    case 'bill':
    case 'delivery':
    case 'school':
      return { yes: 'Add task' };
  }
}

const FROM: Record<Suggestion['rule'], string> = {
  deadline: 'From your tasks',
  stale: 'From your tasks',
  repeat: 'From your tasks',
  trip: 'From your calendar',
  prep: 'From your calendar',
  bill: 'From your mail',
  delivery: 'From your mail',
  school: 'From your mail',
  travel: 'From your mail',
};

function Row({ s, kinds, today }: { s: Suggestion; kinds: readonly Kind[]; today: string }) {
  const prefs = usePrefs();
  const [busy, setBusy] = useState(false);
  const act = actions(s);
  const run = (fn: () => Promise<void>) => {
    setBusy(true);
    void fn().finally(() => setBusy(false));
  };
  const name = title(s, today);
  return (
    <article className="sugg" aria-label={name}>
      <div className="sugg-main">
        <h3 className="sugg-title">
          {'task' in s ? (
            <button type="button" className="sugg-open" onClick={() => openTask(s.task.id)}>
              {name}
            </button>
          ) : (
            name
          )}
        </h3>
        <p className="sugg-why">{s.why}</p>
        <p className="cap sugg-from">
          {FROM[s.rule]} ·{' '}
          {'mail' in s && s.mail.link && (
            <>
              <a className="link" href={s.mail.link} target="_blank" rel="noreferrer">
                View the email
              </a>{' '}
              ·{' '}
            </>
          )}
          <button type="button" className="link" onClick={() => void setRule(s.rule, false, prefs, true)}>
            Stop suggesting these
          </button>
        </p>
      </div>
      <div className="sugg-actions">
        <Button variant="primary" disabled={busy} onClick={() => run(() => acceptSuggestion(s, prefs, kinds, today))}>
          {act.yes}
        </Button>
        {act.alt && (
          <Button disabled={busy} onClick={() => run(() => acceptSuggestion(s, prefs, kinds, today, true))}>
            {act.alt}
          </Button>
        )}
        <LinkButton disabled={busy} onClick={() => run(() => dismissSuggestion(s, prefs))}>
          Not now
        </LinkButton>
      </div>
    </article>
  );
}

/** Quiet suggestions from the tasks and the calendar. Nothing is added or changed until one is accepted. */
export function Suggested({ tasks, kinds, today }: { tasks: readonly Task[]; kinds: readonly Kind[]; today: string }) {
  const list = useSuggestions(tasks, today);
  const prefs = usePrefs();
  const muted = new Set(prefs.muted);
  return (
    <div className="narrow">
      {list.length ? (
        <div className="sugg-list">
          {list.map((s) => (
            <Row key={s.key} s={s} kinds={kinds} today={today} />
          ))}
        </div>
      ) : (
        <EmptyState title="No suggestions">Nothing needs a look right now. Suggestions appear here quietly, and nothing is added until you accept it.</EmptyState>
      )}

      <section className="section" aria-labelledby="sugg-reads">
        <h2 className="h2" id="sugg-reads">
          What Lelo looks at
        </h2>
        <div className="rows">
          {SUGGEST_RULES.map((r) => (
            <div className="row" key={r}>
              <span className="grow">
                {SUGGEST_RULE_TEXT[r].name}
                <span className="cap row-note">{SUGGEST_RULE_TEXT[r].reads}</span>
              </span>
              <Switch label={SUGGEST_RULE_TEXT[r].name} checked={!muted.has(r)} onChange={(on) => void setRule(r, on, prefs)} />
            </div>
          ))}
        </div>
        <p className="cap section-note">
          Lelo reads your tasks and the calendars in{' '}
          <a className="link" {...linkProps('/connections')}>
            Connections
          </a>
          , on this device. Mail is read by Lelo’s server, which keeps only the sender, subject and preview of the messages these rules pick out, for two weeks. Turning a suggestion down with “Not now” keeps it from coming back.
        </p>
      </section>
    </div>
  );
}
