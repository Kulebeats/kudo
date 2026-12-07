import { useState } from 'react';
import {
  Button,
  EmptyState,
  Fold,
  IconButton,
  Kbd,
  KindRing,
  LinkButton,
  Panel,
  ProgressRing,
  Segmented,
  StepBlocks,
  Switch,
  TaskRow,
} from '../components';
import { Add20Regular, Settings20Regular } from '@fluentui/react-icons';
const KINDS = [
  { id: 'people', name: 'People', token: 'people' },
  { id: 'work', name: 'Work', token: 'work' },
  { id: 'errands', name: 'Errands', token: 'errands' },
];

const COLOURS = ['bg', 'side', 'surface', 'surface2', 'line', 'line2', 'text3', 'text2', 'text', 'accent', 'soft', 'now', 'people', 'work', 'errands', 'slate', 'teal', 'gold'];
const TYPE = [
  { size: 28, weight: 600, sample: 'Page title' },
  { size: 20, weight: 600, sample: 'Section figure' },
  { size: 16, weight: 400, sample: 'Body text on the phone' },
  { size: 14, weight: 400, sample: 'Body text on the PC' },
  { size: 12, weight: 400, sample: 'Captions and counts' },
];

// Invented sample rows. Real tasks arrive in 0.2.
const SAMPLE = [
  { id: 'a', title: 'Reply to the planning email', token: 'people', meta: '9:30' },
  { id: 'b', title: 'Draft the quarterly summary and send it round for comments before the end of the week', token: 'work', meta: 'by Thu' },
  { id: 'c', title: 'Collect the parcel', token: 'errands', meta: '' },
];

/** Every shared component in one place, in the current theme. Used for design checks. */
export function Components() {
  const [done, setDone] = useState<Record<string, boolean>>({ c: true });
  const [view, setView] = useState<'week' | 'list' | 'calendar'>('week');
  const [on, setOn] = useState(true);
  const [panel, setPanel] = useState<'drawer' | 'sheet'>();
  const doneCount = SAMPLE.filter((s) => done[s.id]).length;

  return (
    <div className="sheet-grid">
      <section aria-labelledby="cs-type">
        <h2 className="h2" id="cs-type">
          Type scale
        </h2>
        {TYPE.map((t) => (
          <div className="type-sample" key={t.size}>
            <span className="cap num">{t.size}</span>
            <span style={{ fontSize: `var(--t${t.size})`, lineHeight: `var(--l${t.size})`, fontWeight: t.weight }}>{t.sample}</span>
          </div>
        ))}
      </section>

      <section aria-labelledby="cs-colour">
        <h2 className="h2" id="cs-colour">
          Colour
        </h2>
        <div className="swatches">
          {COLOURS.map((c) => (
            <div className="swatch" key={c}>
              <i style={{ background: `var(--${c})` }} />
              <span className="cap">{c}</span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="cs-buttons">
        <h2 className="h2" id="cs-buttons">
          Buttons
        </h2>
        <div className="sheet-stack">
          <Button variant="primary">Primary</Button>
          <Button>Secondary</Button>
          <Button disabled>Disabled</Button>
          <LinkButton>Link</LinkButton>
          <IconButton label="Add">
            <Add20Regular />
          </IconButton>
          <IconButton label="Settings">
            <Settings20Regular />
          </IconButton>
          <Kbd>Ctrl K</Kbd>
        </div>
      </section>

      <section aria-labelledby="cs-choices">
        <h2 className="h2" id="cs-choices">
          Choices
        </h2>
        <div className="sheet-stack">
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'week', label: 'Week' },
              { value: 'list', label: 'List' },
              { value: 'calendar', label: 'Calendar' },
            ]}
          />
          <Switch label="Sample switch" checked={on} onChange={setOn} />
        </div>
      </section>

      <section aria-labelledby="cs-rows">
        <h2 className="h2" id="cs-rows">
          Task rows
        </h2>
        <div className="rows">
          {SAMPLE.map((s) => (
            <TaskRow
              key={s.id}
              title={s.title}
              token={s.token}
              meta={s.meta}
              done={done[s.id]}
              onToggle={(d) => setDone({ ...done, [s.id]: d })}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="cs-progress">
        <h2 className="h2" id="cs-progress">
          Progress and kinds
        </h2>
        <div className="sheet-stack">
          <ProgressRing done={doneCount} total={SAMPLE.length} />
          <span className="num">
            {doneCount} of {SAMPLE.length}
          </span>
          <StepBlocks done={doneCount} total={SAMPLE.length} />
        </div>
        <div className="sheet-stack" style={{ marginTop: 12 }}>
          {KINDS.map((k) => (
            <span key={k.id} className="sheet-stack" style={{ gap: 8 }}>
              <KindRing token={k.token} />
              {k.name}
            </span>
          ))}
        </div>
      </section>

      <section aria-labelledby="cs-fold">
        <h2 className="h2" id="cs-fold">
          Section fold
        </h2>
        <Fold title={<span className="h2">Everything in this plan</span>}>
          <p className="muted">A folded section keeps its heading and hides what is under it.</p>
        </Fold>
      </section>

      <section aria-labelledby="cs-panels">
        <h2 className="h2" id="cs-panels">
          Drawer and sheet
        </h2>
        <div className="sheet-stack">
          <Button onClick={() => setPanel('drawer')}>Open drawer</Button>
          <Button onClick={() => setPanel('sheet')}>Open sheet</Button>
        </div>
        <Panel kind="drawer" title="Task details" open={panel === 'drawer'} onClose={() => setPanel(undefined)}>
          <p className="muted">Task details open here on the PC, full height on the right edge.</p>
        </Panel>
        <Panel kind="sheet" title="Pick a day" open={panel === 'sheet'} onClose={() => setPanel(undefined)}>
          <p className="muted">Pickers open here on the phone.</p>
        </Panel>
      </section>

      <section aria-labelledby="cs-empty">
        <h2 className="h2" id="cs-empty">
          Empty state
        </h2>
        <EmptyState title="Today is clear">Nothing is planned for today.</EmptyState>
      </section>
    </div>
  );
}
