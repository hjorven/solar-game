// Only one tab computes and saves (Web Locks, fallback BroadcastChannel).
// The second tab shows "Game is open in another tab" with "Play here" (takes the lock over).
const LOCK = "solarsails.tab";

export interface TabLock {
  /** called when another tab took over (stop computing and saving) */
  onLost(cb: () => void): void;
  /** take the lock from another tab */
  takeOver(): Promise<void>;
}

export function acquireTabLock(onAcquired: () => void, onBlocked: () => void): TabLock {
  let lostCb: () => void = () => {};
  const id = Math.random().toString(36).slice(2);
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(LOCK) : null;
  let release: (() => void) | null = null;
  let have = false;

  const lockApi = (navigator as Navigator & { locks?: LockManager }).locks;

  function holdWithLocks(steal: boolean): Promise<void> {
    return new Promise((resolve) => {
      lockApi!
        .request(LOCK, steal ? { steal: true } : { ifAvailable: true }, (lock) => {
          if (!lock) {
            resolve();
            onBlocked();
            return undefined;
          }
          have = true;
          onAcquired();
          resolve();
          return new Promise<void>((rel) => (release = rel));
        })
        .catch(() => {
          // lock stolen by another tab
          if (have) {
            have = false;
            lostCb();
          }
        });
    });
  }

  if (bc) {
    bc.onmessage = (ev) => {
      const m = ev.data as { t: string; id: string };
      if (m.id === id) return;
      if (m.t === "hello" && have) bc.postMessage({ t: "taken", id });
      if (m.t === "takeover" && have) {
        have = false;
        release?.();
        lostCb();
      }
      if (m.t === "taken" && !lockApi && !have) onBlocked();
    };
  }

  if (lockApi) void holdWithLocks(false);
  else {
    // fallback: ask others; if nobody answers within 300 ms we own it
    let answered = false;
    const prev = bc?.onmessage;
    if (bc) {
      bc.onmessage = (ev) => {
        if ((ev.data as { t: string }).t === "taken") answered = true;
        prev?.call(bc, ev);
      };
      bc.postMessage({ t: "hello", id });
    }
    setTimeout(() => {
      if (!answered) {
        have = true;
        onAcquired();
      } else onBlocked();
    }, 300);
  }

  return {
    onLost(cb) {
      lostCb = cb;
    },
    async takeOver() {
      bc?.postMessage({ t: "takeover", id });
      if (lockApi) await holdWithLocks(true);
      else {
        have = true;
        onAcquired();
      }
    },
  };
}
