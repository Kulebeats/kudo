import { useState } from 'react';
import { Add16Regular, ChevronRight16Regular, Delete16Regular } from '@fluentui/react-icons';
import { KIND_COLOURS, type KindColour } from '@kudo/shared';
import { IconButton, KindRing } from '../components';
import { addKind, addList, updateKind, updateList } from '../data/actions';
import { isOpen, type Kind, type List, type Task } from '../data/hooks';
import { linkProps } from '../lib/router';

const COLOUR_NAMES: Record<KindColour, string> = {
  people: 'Plum',
  work: 'Rust',
  errands: 'Green',
  slate: 'Slate',
  teal: 'Teal',
  gold: 'Gold',
};

function NameInput({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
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

function AddRow({ label, onAdd }: { label: string; onAdd: (name: string) => void }) {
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

export function ListsScreen({ kinds, lists, tasks }: { kinds: readonly Kind[]; lists: readonly List[]; tasks: readonly Task[] }) {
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
          ))}
          <AddRow label="Add a list" onAdd={(name) => void addList(name, nextOrder(lists))} />
        </div>
      </section>
    </div>
  );
}
