// The shared component set for phone and PC (review item 26). Sizes follow the density tokens in tokens.css.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';
import { Checkmark12Filled, ChevronDown12Regular, Dismiss20Regular, Eye20Regular, EyeOff20Regular } from '@fluentui/react-icons';

function cx(...parts: (string | false | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** The mark beside the name: the tick ring with its tick. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.2l2.8 2.8 5.2-5.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Wordmark({ size }: { size?: number }) {
  return (
    <div className="wordmark">
      <Logo size={size} />
      KuDo
    </div>
  );
}

/** A kind is shown as a hollow ring in the kind's colour. */
export function KindRing({ token }: { token: string }) {
  return <i className="ring" style={{ color: `var(--${token})` }} aria-hidden="true" />;
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary'; wide?: boolean };

export function Button({ variant = 'secondary', wide, className, type = 'button', ...rest }: ButtonProps) {
  return <button type={type} className={cx('btn', variant, wide && 'wide', className)} {...rest} />;
}

export function LinkButton({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx('link', className)} {...rest} />;
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { label: string };

export function IconButton({ label, className, type = 'button', children, ...rest }: IconButtonProps) {
  return (
    <button type={type} className={cx('icon-btn', className)} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string };

export function PasswordField({ label, error, ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className={cx('field', error && 'bad')}>
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          {...rest}
        />
        <IconButton label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown(!shown)}>
          {shown ? <EyeOff20Regular /> : <Eye20Regular />}
        </IconButton>
      </div>
      {error && (
        <p className="field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch(props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      onClick={() => props.onChange(!props.checked)}
    />
  );
}

/** The round box that finishes a task, in the colour of the task's kind. */
export function Tick(props: { token: string; checked: boolean; label: string; onChange?: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      className="tick"
      role="checkbox"
      aria-checked={props.checked}
      aria-label={props.label}
      style={{ color: `var(--${props.token})` }}
      onClick={() => props.onChange?.(!props.checked)}
    >
      <span>
        <Checkmark12Filled />
      </span>
    </button>
  );
}

/** One task in a ruled list. */
export function TaskRow(props: {
  title: string;
  token: string;
  done?: boolean;
  meta?: ReactNode;
  onToggle?: (done: boolean) => void;
}) {
  return (
    <div className={cx('row task', props.done && 'done')}>
      <Tick
        token={props.token}
        checked={!!props.done}
        label={props.done ? `Mark "${props.title}" not done` : `Finish "${props.title}"`}
        onChange={props.onToggle}
      />
      <span className="title">{props.title}</span>
      {props.meta && <span className="meta">{props.meta}</span>}
    </div>
  );
}

/** Step progress: one block per step. */
export function StepBlocks({ done, total }: { done: number; total: number }) {
  return (
    <span className="segs" role="img" aria-label={`${done} of ${total} steps done`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < done ? 'on' : undefined} />
      ))}
    </span>
  );
}

export function ProgressRing({ done, total, size = 40 }: { done: number; total: number; size?: number }) {
  const length = 2 * Math.PI * 16;
  const share = total > 0 ? done / total : 0;
  return (
    <svg className="progress-ring" role="img" aria-label={`${done} of ${total} done`} width={size} height={size} viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="16" fill="none" stroke="var(--line2)" strokeWidth="5" />
      <circle
        cx="20"
        cy="20"
        r="16"
        fill="none"
        stroke="var(--accent)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={length}
        strokeDashoffset={length * (1 - share)}
        transform="rotate(-90 20 20)"
        opacity={share > 0 ? 1 : 0}
      />
    </svg>
  );
}

/** A section that folds away under its heading. */
export function Fold(props: { title: ReactNode; headClassName?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={props.headClassName ?? 'fold-head'}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {props.title}
        <ChevronDown12Regular className="chev" />
      </button>
      <div className={cx('fold', !open && 'shut')} id={id}>
        <div>{props.children}</div>
      </div>
    </>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  );
}

/**
 * A drawer on the right edge (task details on PC) or a sheet from the bottom (pickers on the phone).
 * Both are native dialogs, so Escape closes them and focus stays inside while they are open.
 */
export function Panel(props: {
  kind: 'drawer' | 'sheet' | 'screen';
  title: string;
  open: boolean;
  onClose: () => void;
  /** The title is for screen readers only; the panel shows its own heading. */
  hideTitle?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { open } = props;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={cx('panel', props.kind)}
      aria-label={props.title}
      onClose={props.onClose}
      onClick={(e) => {
        // A click on the dimmed area outside the panel closes it.
        if (e.target === ref.current) props.onClose();
      }}
    >
      {open && (
        <>
          <div className="panel-head">
            <h2 className={props.hideTitle ? 'sr-only' : undefined}>{props.title}</h2>
            {props.hideTitle && <span />}
            <IconButton label="Close" onClick={props.onClose}>
              <Dismiss20Regular />
            </IconButton>
          </div>
          {props.children}
        </>
      )}
    </dialog>
  );
}
