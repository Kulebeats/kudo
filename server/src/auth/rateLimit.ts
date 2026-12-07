/**
 * Slows password guessing. Counts failed sign-ins per address and in total, in memory.
 * One server process serves one person, so memory is enough.
 */
export class FailureLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string): number[] {
    const cutoff = this.now() - this.windowMs;
    const kept = (this.failures.get(key) ?? []).filter((t) => t > cutoff);
    if (kept.length) this.failures.set(key, kept);
    else this.failures.delete(key);
    return kept;
  }

  /** Seconds until another try is allowed, or 0 when one is allowed now. */
  retryAfter(key: string): number {
    const kept = this.recent(key);
    if (kept.length < this.limit) return 0;
    const oldest = kept[kept.length - this.limit] ?? this.now();
    return Math.max(1, Math.ceil((oldest + this.windowMs - this.now()) / 1000));
  }

  fail(key: string): void {
    const kept = this.recent(key);
    kept.push(this.now());
    this.failures.set(key, kept);
    if (this.failures.size > 10_000) for (const k of [...this.failures.keys()]) this.recent(k);
  }

  /** Takes back the latest failure, for a try that turned out to succeed. */
  forgetOne(key: string): void {
    const kept = this.failures.get(key);
    kept?.pop();
    if (kept && kept.length === 0) this.failures.delete(key);
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}
