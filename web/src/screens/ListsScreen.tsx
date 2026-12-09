import { useId, useState } from 'react';
import { Add16Regular, ArrowDown16Regular, ArrowUp16Regular, ChevronRight16Regular, Delete16Regular } from '@fluentui/react-icons';
import { inView, KIND_COLOURS, labelsInUse, packingItems, VIEW_WHEN, VIEW_WHEN_TEXT, type KindColour, type ViewData } from '@kudo/shared';
import { Button, IconButton, KindRing, LinkButton, Switch } from '../components';
import {
  addKind,
  addList,
  addTemplate,
  addView,
  applyTemplate,
  moveSection,
  removeSection,
  renameSection,
  updateKind,
  updateList,
  updateTemplate,
  updateView,
} from '../data/actions';
import { isOpen, type Kind, type List, type Task, type Template, type View } from '../data/hooks';
import { linkProps } from '../lib/router';

const COLOUR_NAMES: Record<KindColour, string> = {
  people: 'Plum',
  work: 'Rust',
  errands: 'Green',
  slate: 'Slate',
  teal: 'Teal',
  gold: 'Gold',
};

export function NameInput({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const v = draft?.trim();
    setDraft(null);
    if (v && v !== value) onSave(v.slice(0, 60));
  };
  return (
    <input
      className="inline-input"
      type="text"
      aria-label={label}
      maxLength={60}
      value={draft ?? value}
      onFocus={() => setDraft(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function AddRow({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
  const [draft, setDraft] = useState('');
  const submit = () => {
    const v = draft.trim();
    if (!v) return;
    setDraft('');
    onAdd(v.slice(0, 60));
  };
  return (
    <div className="add-row">
      <Add16Regular style={{ width: 20 }} />
      <input
        className="inline-input"
        type="text"
        aria-label={label}
        placeholder={label}
        maxLength={60}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        onBlur={submit}
      />
    </div>
  );
}

type ViewFields = Omit<ViewData, 'order' | 'deleted'>;

/** The parts of a saved view. Empty parts match every task. */
function ViewForm({ start, kinds, lists, labels, submit, onDone }: { start: ViewFields; kinds: readonly Kind[]; lists: readonly List[]; labels: readonly string[]; submit: string; onDone: (v: ViewFields) => void }) {
  // Only the parts a person edits: a saved view also carries its id, which is not a field to send back.
  const [v, setV] = useState<ViewFields>(() => ({
    name: start.name,
    kindId: start.kindId,
    listId: start.listId,
    label: start.label,
    important: start.important,
    when: start.when,
    words: start.words,
  }));
  const set = (f: Partial<ViewFields>) => setV((x) => ({ ...x, ...f }));
  const id = useId();
  return (
    <form
      className="cal-add view-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (v.name.trim()) onDone({ ...v, name: v.name.trim().slice(0, 60), words: v.words.trim().slice(0, 100) });
      }}
    >
      <label htmlFor={`${id}-name`}>Name</label>
      <input id={`${id}-name`} type="text" required maxLength={60} placeholder="Waiting on someone" value={v.name} onChange={(e) => set({ name: e.target.value })} />
      <label htmlFor={`${id}-when`}>When</label>
      <select id={`${id}-when`} value={v.when} onChange={(e) => set({ when: e.target.value as ViewFields['when'] })}>
        {VIEW_WHEN.map((w) => (
          <option key={w} value={w}>
            {VIEW_WHEN_TEXT[w]}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-kind`}>Kind</label>
      <select id={`${id}-kind`} value={v.kindId ?? ''} onChange={(e) => set({ kindId: e.target.value || null })}>
        <option value="">Any kind</option>
        {kinds.map((k) => (
          <option key={k.id} value={k.id}>
            {k.name}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-list`}>List</label>
      <select id={`${id}-list`} value={v.listId ?? ''} onChange={(e) => set({ listId: e.target.value || null })}>
        <option value="">Any list</option>
        {lists.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-label`}>Label</label>
      <input
        id={`${id}-label`}
        type="text"
        list={`${id}-labels`}
        placeholder="Any label"
        value={v.label ? `@${v.label}` : ''}
        onChange={(e) => {
          const w = e.target.value.trim().replace(/^@/, '').toLowerCase();
          set({ label: /^[\p{L}\p{N}_-]{1,30}$/u.test(w) ? w : null });
        }}
      />
      <datalist id={`${id}-labels`}>
        {labels.map((l) => (
          <option key={l} value={`@${l}`} />
        ))}
      </datalist>
      <label htmlFor={`${id}-words`}>Words in the title or notes</label>
      <input id={`${id}-words`} type="text" maxLength={100} placeholder="Any words" value={v.words} onChange={(e) => set({ words: e.target.value })} />
      <div className="row view-important">
        <span className="grow">Important only</span>
        <Switch label="Important only" checked={v.important} onChange={(on) => set({ important: on })} />
      </div>
      <div>
        <Button type="submit" variant="primary" disabled={!v.name.trim()}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

const EMPTY_VIEW: ViewFields = { name: '', kindId: null, listId: null, label: null, important: false, when: 'any', words: '' };

function viewSummary(v: View, kinds: readonly Kind[], lists: readonly List[]): string {
  const parts = [VIEW_WHEN_TEXT[v.when]];
  if (v.kindId) parts.push(kinds.find((k) => k.id === v.kindId)?.name ?? 'a kind');
  if (v.listId) parts.push(lists.find((l) => l.id === v.listId)?.name ?? 'a list');
  if (v.label) parts.push(`@${v.label}`);
  if (v.important) parts.push('important');
  if (v.words) parts.push(`“${v.words}”`);
  return parts.join(', ');
}

function TemplateRow({ t, kinds, lists, today }: { t: Template; kinds: readonly Kind[]; lists: readonly List[]; today: string }) {
  const [open, setOpen] = useState(!t.items);
  const [items, setItems] = useState<string | null>(null);
  const id = useId();
  const n = packingItems(t.items).length;
  return (
    <div className="tpl">
      <div className="row">
        <NameInput value={t.name} label={`Name of the template ${t.name}`} onSave={(name) => void updateTemplate(t, { name }, `Renamed the template to “${name}”`)} />
        <span className="cap num">{n ? `${n} item${n === 1 ? '' : 's'}` : ''}</span>
        <Button disabled={!n} onClick={() => void applyTemplate(t, today)}>
          Use
        </Button>
        <LinkButton onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Done' : 'Edit'}
        </LinkButton>
        <IconButton label={`Delete the template ${t.name}`} onClick={() => void updateTemplate(t, { deleted: true }, `Deleted the template ${t.name}`)}>
          <Delete16Regular />
        </IconButton>
      </div>
      {open && (
        <div className="cal-add tpl-edit">
          <label htmlFor={`${id}-items`}>Items, one per line</label>
          <textarea
            id={`${id}-items`}
            className="packing"
            rows={6}
            maxLength={4000}
            value={items ?? t.items}
            onChange={(e) => setItems(e.target.value)}
            onBlur={() => {
              if (items !== null && items !== t.items) void updateTemplate(t, { items });
              setItems(null);
            }}
          />
          <label htmlFor={`${id}-as`}>Adds</label>
          <select id={`${id}-as`} value={t.asSteps ? 'steps' : 'tasks'} onChange={(e) => void updateTemplate(t, { asSteps: e.target.value === 'steps' })}>
            <option value="steps">One task, with the items as its steps</option>
            <option value="tasks">One task for each item</option>
          </select>
          <label htmlFor={`${id}-list`}>Into</label>
          <select id={`${id}-list`} value={t.listId ?? ''} onChange={(e) => void updateTemplate(t, { listId: e.target.value || null })}>
            <option value="">The plan, for today</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          <label htmlFor={`${id}-kind`}>Kind</label>
          <select id={`${id}-kind`} value={t.kindId ?? ''} onChange={(e) => void updateTemplate(t, { kindId: e.target.value || null })}>
            <option value="">No kind</option>
            {kinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

export function ListsScreen({
  kinds,
  lists,
  tasks,
  views,
  templates,
  today,
}: {
  kinds: readonly Kind[];
  lists: readonly List[];
  tasks: readonly Task[];
  views: readonly View[];
  templates: readonly Template[];
  today: string;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const labels = labelsInUse(tasks);
  const openIn = (pred: (t: Task) => boolean) => tasks.filter((t) => isOpen(t) && pred(t)).length;
  const nextOrder = (items: readonly { order: number }[]) => Math.max(0, ...items.map((i) => i.order)) + 1;
  return (
    <div className="narrow">
      <section className="section" aria-labelledby="li-kinds" style={{ marginTop: 0 }}>
        <h2 className="h2" id="li-kinds">
          Kinds
        </h2>
        <p className="cap" style={{ marginBottom: 8 }}>
          Every task has a kind. Rename them, pick a colour, or add one for personal tasks.
        </p>
        <div className="rows">
          {kinds.map((k) => (
            <div className="row" key={k.id}>
              <KindRing token={k.colour} />
              <NameInput value={k.name} label={`Name of the kind ${k.name}`} onSave={(name) => void updateKind(k, { name }, `Renamed the kind to “${name}”`)} />
              <span className="colours" role="group" aria-label={`Colour of ${k.name}`}>
                {KIND_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={k.colour === c}
                    aria-label={COLOUR_NAMES[c]}
                    title={COLOUR_NAMES[c]}
                    onClick={() => k.colour !== c && void updateKind(k, { colour: c }, `${k.name} is now ${COLOUR_NAMES[c].toLowerCase()}`)}
                  >
                    <KindRing token={c} />
                  </button>
                ))}
              </span>
              <a className="icon-btn" aria-label={`Open ${k.name}`} {...linkProps(`/kinds/${k.id}`)}>
                <ChevronRight16Regular />
              </a>
              <IconButton
                label={`Delete the kind ${k.name}`}
                onClick={() => {
                  const n = openIn((t) => t.kindId === k.id);
                  void updateKind(k, { deleted: true }, n ? `Deleted ${k.name}. Its ${n} open task${n === 1 ? ' has' : 's have'} no kind now` : `Deleted ${k.name}`);
                }}
              >
                <Delete16Regular />
              </IconButton>
            </div>
          ))}
          <AddRow label="Add a kind" onAdd={(name) => void addKind(name, KIND_COLOURS[(kinds.length + 3) % KIND_COLOURS.length]!, nextOrder(kinds))} />
        </div>
      </section>

      <section className="section" aria-labelledby="li-lists">
        <h2 className="h2" id="li-lists">
          Lists
        </h2>
        <div className="rows">
          {lists.map((l) => (
            <div className="row" key={l.id}>
              <NameInput value={l.name} label={`Name of the list ${l.name}`} onSave={(name) => void updateList(l, { name }, `Renamed the list to “${name}”`)} />
              <span className="cap num">{openIn((t) => t.listId === l.id)}</span>
              <a className="icon-btn" aria-label={`Open ${l.name}`} {...linkProps(`/lists/${l.id}`)}>
                <ChevronRight16Regular />
              </a>
              <IconButton label={`Delete the list ${l.name}`} onClick={() => void updateList(l, { deleted: true }, `Deleted the list ${l.name}. Its tasks stay in the plan`)}>
                <Delete16Regular />
              </IconButton>
            </div>
          )).flatMap((row, i) => {
            const l = lists[i]!;
            return [
              row,
              ...l.sections.map((sec, j) => (
                <div className="row sec-row" key={`${l.id}-${sec.id}`}>
                  <NameInput value={sec.name} label={`Name of the section ${sec.name} in ${l.name}`} onSave={(name) => void renameSection(l, sec.id, name)} />
                  <IconButton label={`Move ${sec.name} up`} disabled={j === 0} onClick={() => void moveSection(l, sec.id, -1)}>
                    <ArrowUp16Regular />
                  </IconButton>
                  <IconButton label={`Move ${sec.name} down`} disabled={j === l.sections.length - 1} onClick={() => void moveSection(l, sec.id, 1)}>
                    <ArrowDown16Regular />
                  </IconButton>
                  <IconButton label={`Remove the section ${sec.name}`} onClick={() => void removeSection(l, sec.id)}>
                    <Delete16Regular />
                  </IconButton>
                </div>
              )),
            ];
          })}
          <AddRow label="Add a list" onAdd={(name) => void addList(name, nextOrder(lists))} />
        </div>
        <p className="cap section-note">Sections are added on the list’s own page.</p>
      </section>

      <section className="section" aria-labelledby="li-views">
        <h2 className="h2" id="li-views">
          Saved views
        </h2>
        <p className="cap" style={{ marginBottom: 8 }}>
          A view keeps a filter one tap away in the sidebar, such as “Waiting on someone” (@waiting) or “Calls this week”.
        </p>
        <div className="rows">
          {views.map((v) =>
            editing === v.id ? (
              <ViewForm
                key={v.id}
                start={v}
                kinds={kinds}
                lists={lists}
                labels={labels}
                submit="Save the view"
                onDone={(f) => {
                  setEditing(null);
                  void updateView(v, f, `Saved the view “${f.name}”`);
                }}
              />
            ) : (
              <div className="row" key={v.id}>
                <span className="grow">
                  {v.name}
                  <span className="cap row-note">{viewSummary(v, kinds, lists)}</span>
                </span>
                <span className="cap num">{tasks.filter((t) => inView(t, v, today)).length}</span>
                <LinkButton onClick={() => setEditing(v.id)} aria-label={`Edit ${v.name}`}>
                  Edit
                </LinkButton>
                <a className="icon-btn" aria-label={`Open ${v.name}`} {...linkProps(`/views/${v.id}`)}>
                  <ChevronRight16Regular />
                </a>
                <IconButton label={`Delete the view ${v.name}`} onClick={() => void updateView(v, { deleted: true }, `Deleted the view ${v.name}`)}>
                  <Delete16Regular />
                </IconButton>
              </div>
            ),
          )}
        </div>
        {adding ? (
          <ViewForm
            start={EMPTY_VIEW}
            kinds={kinds}
            lists={lists}
            labels={labels}
            submit="Add the view"
            onDone={(f) => {
              setAdding(false);
              void addView({ ...f, order: nextOrder(views) });
            }}
          />
        ) : (
          <p className="mail-actions">
            <Button onClick={() => setAdding(true)}>Add a view</Button>
          </p>
        )}
        {labels.length > 0 && <p className="cap section-note">Labels in use: {labels.map((l) => `@${l}`).join(' ')}. Add one to a task in quick add, such as “call the plumber @waiting”.</p>}
      </section>

      <section className="section" aria-labelledby="li-templates">
        <h2 className="h2" id="li-templates">
          Templates
        </h2>
        <p className="cap" style={{ marginBottom: 8 }}>
          Lines you add again and again, such as a month-end routine or the start of a school term. “Use” adds them in one go.
        </p>
        <div className="rows">
          {templates.map((t) => (
            <TemplateRow key={t.id} t={t} kinds={kinds} lists={lists} today={today} />
          ))}
          <AddRow label="Add a template" onAdd={(name) => void addTemplate({ name, order: nextOrder(templates) })} />
        </div>
      </section>
    </div>
  );
}
