import { useEffect, useRef, useState } from "react";
import { checksPerMinute, imageCheckPath, retrySeconds } from "@shared/openaiImage";
import { trackEvent } from "@/lib/analytics";
import type { CheckItem } from "@/lib/imageCheckBatch";
import { useIsMobile } from "./useMobile";

const errors: Record<number, string> = {
  400: "OpenAI could not check this file. Try the original image download.",
  413: "Choose an image up to 10 MB.",
  415: "Choose a JPG, PNG, WebP or GIF image.",
  429: "Too many checks. Please retry later.",
  503: "Verification is currently unavailable. Try again later.",
};

export function batchSize(n: number) {
  return n === 0 ? "0" : n === 1 ? "1" : n <= 5 ? "2-5" : n <= 10 ? "6-10" : n <= 20 ? "11-20" : "21+";
}

export function useImageChecks() {
  const [items, setItems] = useState<CheckItem[]>([]);
  const [paused, setPaused] = useState(false);
  const [wait, setWait] = useState(0);
  const [limited, setLimited] = useState(false);
  const parallel = useIsMobile() ? 1 : 2;
  const requests = useRef(new Map<string, AbortController>());
  const starts = useRef<number[]>([]);
  const cooldown = useRef(0);
  const run = useRef<{ start: number; completed: number; failed: number } | null>(null);
  const queued = items.filter(item => item.status === "queued");
  const checking = items.filter(item => item.status === "checking").length;

  useEffect(() => {
    const current = requests.current;
    return () => current.forEach(controller => controller.abort());
  }, []);

  async function send(item: CheckItem) {
    const controller = new AbortController();
    requests.current.set(item.id, controller);
    starts.current.push(Date.now());
    const timeout = setTimeout(() => controller.abort("timeout"), 45000);
    let result: Partial<CheckItem>;
    let status = 0;
    try {
      const response = await fetch(imageCheckPath, {
        method: "POST", body: item.file, headers: { "Content-Type": item.file.type },
        credentials: "omit", redirect: "error", signal: controller.signal,
      });
      status = response.status;
      if (status === 429) {
        const seconds = retrySeconds(response.headers.get("Retry-After"));
        cooldown.current = Math.max(cooldown.current, Date.now() + seconds * 1000);
        trackEvent("image_check_limited", { retry_after: seconds });
      }
      if (response.ok) {
        const report = await response.json();
        if (!report?.c2pa || !report?.synthid) throw new Error("Incomplete response");
        result = { status: "complete", report, checkedAt: new Date().toISOString() };
      } else if (status === 429 && !item.retried) {
        result = { status: "queued", retried: true };
      } else {
        result = { status: "failed", error: errors[status] || "Verification failed. Please try again." };
      }
    } catch {
      if (controller.signal.aborted && controller.signal.reason !== "timeout") return;
      result = { status: "failed", error: "Could not reach the service. Check your connection and retry." };
    } finally {
      clearTimeout(timeout);
      requests.current.delete(item.id);
    }
    if (run.current && result.status === "complete") run.current.completed++;
    if (run.current && result.status === "failed") {
      run.current.failed++;
      trackEvent("image_check_failed", { error_code: status || "network" });
    }
    setItems(list => list.map(row => row.id === item.id ? { ...row, ...result } : row));
  }

  // Only explicitly approved rows enter the queue. A later import always starts as ready.
  useEffect(() => {
    if (!checking && !queued.length && run.current) {
      const { start, completed, failed } = run.current;
      run.current = null;
      trackEvent("image_check_finished", {
        completed_count: completed, failed_count: failed, duration_ms: Date.now() - start,
        batch_size: batchSize(completed + failed),
      });
      if (completed && items.length > 1 && items.every(row => row.status === "complete")) {
        trackEvent("image_check_batch_completed", { batch_size: batchSize(items.length) });
      }
    }
    if (!queued.length || paused) {
      setWait(0);
      return;
    }
    const now = Date.now();
    starts.current = starts.current.filter(time => time + 61000 > now);
    const next = starts.current.length >= checksPerMinute ? starts.current[0] + 61000 : 0;
    const delay = Math.max(next, cooldown.current) - now;
    if (delay > 0) {
      setLimited(cooldown.current > now);
      setWait(Math.ceil(delay / 1000));
      const timer = setTimeout(() => setWait(remaining => remaining - 1), Math.min(delay, 1000));
      return () => clearTimeout(timer);
    }
    setWait(0);
    const ready = queued.filter(row => !requests.current.has(row.id))
      .slice(0, Math.min(Math.max(0, parallel - checking), checksPerMinute - starts.current.length));
    if (!ready.length) return;
    setItems(list => list.map(row => ready.includes(row) ? { ...row, status: "checking" } : row));
    ready.forEach(send);
  }, [items, paused, wait, parallel]);

  function enqueue(status: "ready" | "failed") {
    const selected = items.filter(row => row.status === status);
    if (!selected.length) return;
    run.current ??= { start: Date.now(), completed: 0, failed: 0 };
    trackEvent(status === "failed" ? "image_check_retry" : "image_check_started", {
      image_count: selected.length, batch_size: batchSize(selected.length), concurrency: parallel,
    });
    if (status === "ready" && items.length > 1) {
      trackEvent("image_check_batch_started", { batch_size: batchSize(items.length) });
    }
    setItems(list => list.map(row => selected.includes(row)
      ? { ...row, status: "queued", error: undefined, retried: false } : row));
  }

  function cancelPending() {
    setPaused(false);
    setItems(list => list.map(row => row.status === "queued" ? { ...row, status: "ready" } : row));
    trackEvent("image_check_cancelled", { image_count: queued.length });
  }

  return { items, setItems, enqueue, paused, setPaused, cancelPending, wait, limited, checking, pending: queued.length };
}
