const hour = 60 * 60 * 1000;
const initialDelay = 15_000;
const retryDelay = 120_000;

// A failed scheduled check gets one quick retry. Manual checks also restart the hourly clock.
export function scheduleUpdateChecks(
  automatic: boolean,
  run: (signal: AbortSignal, background: boolean) => Promise<boolean>,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastAttempt = 0;
  let pending: Promise<void> | undefined;
  function schedule(delay: number, retry = false) {
    clearTimeout(timer);
    if (automatic && !signal.aborted) timer = setTimeout(() => void check(true, retry), delay);
  }
  function check(background = false, retry = false): Promise<void> {
    if (pending) return pending;
    if (signal.aborted) return Promise.resolve();
    clearTimeout(timer);
    lastAttempt = Date.now();
    pending = run(signal, background)
      .then((ok) => {
        const retrySoon = background && !retry && !ok;
        schedule(retrySoon ? retryDelay : hour, retrySoon);
      })
      .finally(() => {
        pending = undefined;
      });
    return pending;
  }
  function resume() {
    if (!pending && Date.now() - lastAttempt >= hour) schedule(initialDelay);
  }
  if (automatic) {
    schedule(initialDelay);
    window.addEventListener("focus", resume);
  }
  return {
    check: () => check(),
    /** Starts a new pass even when one is already running. */
    async recheck() {
      await pending;
      await check();
    },
    stop() {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("focus", resume);
    },
  };
}
