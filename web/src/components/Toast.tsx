import { dismissToast, useToast } from '../data/undo';
import { KindRing } from './index';

export function ToastHost({ aboveBar }: { aboveBar: boolean }) {
  const toast = useToast();
  return (
    <div role="status" aria-live="polite">
      {toast && (
        <div className={aboveBar ? 'toast' : 'toast no-bar'} key={toast.id}>
          <span className="msg">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                dismissToast();
                void toast.undo?.();
              }}
            >
              Undo
            </button>
          )}
          {toast.choices && (
            <span className="choices">
              {toast.choices.map((c) => (
                <button
                  type="button"
                  key={c.label}
                  onClick={() => {
                    dismissToast();
                    void c.run();
                  }}
                >
                  {c.token && <KindRing token={c.token} />}
                  {c.label}
                </button>
              ))}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
