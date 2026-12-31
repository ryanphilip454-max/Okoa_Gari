"use client";

import { useCallback, useEffect, useRef } from "react";

function createCoalescer(
  run: () => Promise<void>,
  delayMs: number,
): { trigger: () => void; dispose: () => void } {
  let running = false;
  let queued = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, ms);
  };

  const tick = async () => {
    if (disposed) return;
    if (running) {
      queued = true;
      return;
    }
    running = true;
    try {
      await run();
    } catch {
      // Transient network failure: a later trigger retries.
    } finally {
      running = false;
      if (queued && !disposed) {
        queued = false;
        schedule(delayMs);
      }
    }
  };

  const trigger = () => {
    if (disposed) return;
    if (running) {
      queued = true;
      return;
    }
    if (!timer) schedule(delayMs);
  };

  const dispose = () => {
    disposed = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return { trigger, dispose };
}

/**
 * Returns a stable trigger function that runs `task` debounced, at most one run
 * at a time, with at most one trailing run queued. Prevents bursts of Realtime
 * events from stacking overlapping Server Action POSTs and exhausting browser
 * connections to our origin.
 */
export function useCoalescedTrigger(
  task: () => Promise<void>,
  delayMs = 200,
): () => void {
  const taskRef = useRef(task);
  const coalescerRef = useRef<ReturnType<typeof createCoalescer> | null>(null);

  useEffect(() => {
    taskRef.current = task;
  }, [task]);

  useEffect(() => {
    const coalescer = createCoalescer(() => taskRef.current(), delayMs);
    coalescerRef.current = coalescer;
    return () => {
      coalescer.dispose();
      coalescerRef.current = null;
    };
  }, [delayMs]);

  return useCallback(() => {
    coalescerRef.current?.trigger();
  }, []);
}
