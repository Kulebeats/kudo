import { useCallback, useEffect, useRef, useState } from 'react';

// Voice entry through the browser's own speech service (Chrome, Edge, Safari). Firefox has none,
// and then the mic button is not shown: the keyboard's own mic still works there.

interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternative;
}
interface SpeechResultEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: SpeechResult };
}
interface SpeechErrorEvent {
  readonly error: string;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const dictationSupported = (): boolean => recognitionClass() !== null;

const ERRORS: Record<string, string> = {
  'not-allowed': 'KuDo can’t use the microphone. Allow it in the browser’s site settings, or use the mic on your keyboard.',
  'service-not-allowed': 'Voice entry is turned off in this browser. The mic on your keyboard still works.',
  'audio-capture': 'No microphone was found.',
  network: 'Voice entry needs an internet connection.',
  'no-speech': 'Didn’t catch anything. Tap the mic and try again.',
  'language-not-supported': 'Voice entry doesn’t support this language here.',
};

export interface Dictation {
  supported: boolean;
  listening: boolean;
  /** What is being heard right now, before the browser settles on it. */
  interim: string;
  error: string | null;
  start(): void;
  stop(): void;
  toggle(): void;
}

/**
 * Listens until stopped (or until the browser stops after a silence) and hands over each
 * finished phrase (see newWords for Android's repeated results).
 */
export function useDictation(onPhrase: (text: string) => void): Dictation {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const handler = useRef(onPhrase);
  useEffect(() => {
    handler.current = onPhrase;
  });

  const stop = useCallback(() => rec.current?.stop(), []);

  const start = useCallback(() => {
    const Rec = recognitionClass();
    if (!Rec || rec.current) return;
    const r = new Rec();
    r.lang = navigator.language || 'en-GB';
    r.continuous = true;
    r.interimResults = true;
    const finals: string[] = [];
    const phrases: string[] = [];
    const repeatsEarlier = /Android/i.test(navigator.userAgent);
    r.onresult = (e) => {
      let heard = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i]!;
        const text = result[0]?.transcript ?? '';
        if (!result.isFinal) {
          heard += text;
          continue;
        }
        if (finals[i] !== undefined) continue;
        const fresh = newWords(finals[i - 1], phrases, text, repeatsEarlier);
        finals[i] = text;
        if (fresh) {
          phrases.push(fresh);
          handler.current(fresh);
        }
      }
      setInterim(heard.trim());
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') setError(ERRORS[e.error] ?? 'Voice entry stopped. Try again, or use the mic on your keyboard.');
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
      setInterim('');
    };
    setError(null);
    try {
      r.start();
    } catch {
      setError('Voice entry couldn’t start. Try again, or use the mic on your keyboard.');
      return;
    }
    rec.current = r;
    setListening(true);
  }, []);

  const toggle = useCallback(() => (rec.current ? stop() : start()), [start, stop]);

  useEffect(() => () => rec.current?.abort(), []);

  return { supported: dictationSupported(), listening, interim, error, start, stop, toggle };
}

/**
 * The words of a finished result that are new. Chrome on Android can send each result with
 * everything said before it in front; only there, and only when the result starts with all the
 * earlier ones, is that part cut. Elsewhere "Buy milk" then "Buy milk for Mum" stay two phrases.
 */
export function newWords(lastResult: string | undefined, heardSoFar: readonly string[], text: string, repeatsEarlier: boolean): string {
  const tidy = (t: string) => t.trim().replace(/\s+/g, ' ');
  const said = tidy(text);
  if (!repeatsEarlier) return said;
  // The earlier speech may come back as the last result as sent, or as the phrases heard so far.
  const prefix = [tidy(lastResult ?? ''), tidy(heardSoFar.join(' '))]
    .filter((p) => p && said.toLowerCase().startsWith(p.toLowerCase()))
    .sort((x, y) => y.length - x.length)[0];
  return prefix ? said.slice(prefix.length).trim() : said;
}

const ABBREVIATIONS = /(?:^|\s)(?:dr|mr|mrs|ms|st|no|vs|etc)$/i;

/**
 * Splits what was said into task lines: at "next task" / "new task", and at the end of a
 * sentence when the browser adds full stops (Safari does), but not after "Dr." and the like.
 */
export function phraseToLines(phrase: string): string[] {
  const parts = phrase.split(/[\s,.]*\b(?:next|new|another)\s+task\b[\s,.:]*/i);
  const lines: string[] = [];
  for (const part of parts) {
    let at = 0;
    const re = /[.!?]\s+(?=\p{Lu})/gu;
    let m: RegExpExecArray | null;
    while ((m = re.exec(part))) {
      const head = part.slice(at, m.index);
      if (ABBREVIATIONS.test(head)) continue;
      lines.push(head);
      at = m.index + m[0].length;
    }
    lines.push(part.slice(at));
  }
  return lines.map((l) => l.trim().replace(/[.!?]+$/, '').trim()).filter(Boolean);
}
