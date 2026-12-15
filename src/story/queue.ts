// Waiting lines and the visible line (plan 1.2 rules 2 and 3).
// Priority 3 = goal/system, 2 = story, 1 = mark. At most 3 waiting, sorted by priority, then age.
// A waiting line replaces the visible one only after its minimum reading time.
// Marks that wait longer than 10 s go to the log only.

export interface QueueItem {
  id: string;
  prio: 1 | 2 | 3;
  /** nowMs when it became due */
  since: number;
  /** insertion order, tie-break */
  seq: number;
}

export interface Shown {
  item: QueueItem;
  shownAt: number;
  ttl: number;
  minMs: number;
}

export const MAX_WAITING = 3;
export const MARK_MAX_WAIT_MS = 10_000;

export const ttlFor = (chars: number): number => 6000 + 40 * chars;
export const minMsFor = (chars: number): number => 2500 + 30 * chars;

function before(a: QueueItem, b: QueueItem): boolean {
  if (a.prio !== b.prio) return a.prio > b.prio;
  if (a.since !== b.since) return a.since < b.since;
  return a.seq < b.seq;
}

export class LineQueue {
  waiting: QueueItem[] = [];
  active: Shown | null = null;
  private seq = 0;

  push(id: string, prio: 1 | 2 | 3, now: number): void {
    const it: QueueItem = { id, prio, since: now, seq: this.seq++ };
    // keep sorted (insertion sort, tiny list)
    let i = this.waiting.length;
    while (i > 0 && before(it, this.waiting[i - 1])) i--;
    this.waiting.splice(i, 0, it);
  }

  has(id: string): boolean {
    if (this.active?.item.id === id) return true;
    for (const w of this.waiting) if (w.id === id) return true;
    return false;
  }

  remove(id: string): void {
    const i = this.waiting.findIndex((w) => w.id === id);
    if (i >= 0) this.waiting.splice(i, 1);
  }

  /**
   * Advance to `now`. `chars(id)` gives the text length for ttl/minMs.
   * Returns the newly shown item (or null) and the items dropped to the log.
   */
  step(now: number, chars: (id: string) => number, dropped: QueueItem[]): QueueItem | null {
    const w = this.waiting;
    if (w.length) {
      for (let i = w.length - 1; i >= 0; i--) {
        if (w[i].prio === 1 && now - w[i].since > MARK_MAX_WAIT_MS) dropped.push(...w.splice(i, 1));
      }
      // over capacity: drop the lowest-ranked line below priority 3 (to the log). Priority 3 is never dropped.
      while (w.length > MAX_WAITING) {
        let j = -1;
        for (let i = w.length - 1; i >= 0; i--) if (w[i].prio < 3) { j = i; break; }
        if (j < 0) break;
        dropped.push(...w.splice(j, 1));
      }
    }
    const a = this.active;
    if (a && now >= a.shownAt + a.ttl) this.active = null;
    if (!w.length) return null;
    if (this.active && now < this.active.shownAt + this.active.minMs) return null;
    const it = w.shift()!;
    const n = chars(it.id);
    this.active = { item: it, shownAt: now, ttl: ttlFor(n), minMs: minMsFor(n) };
    return it;
  }

  clear(): void {
    this.waiting = [];
    this.active = null;
  }
}
