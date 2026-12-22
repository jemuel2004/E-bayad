import { useEffect, useRef } from "react";
import { useChatOptional } from "../context/ChatContext";

/**
 * Re-runs `refresh` when the server says data in one of `topics` changed
 * ("payments", "clients", "reservations", "rooms") - e.g. another admin
 * approved a payment, or the admin edited this client's down payment.
 * The page re-fetches from the API, so what it shows is always what the
 * backend saved. Bursts of changes are coalesced into one refresh.
 */
export function useLiveRefresh(topics: string[], refresh: () => void, delayMs = 350) {
  const ctx = useChatOptional();
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const key = topics.join(",");

  useEffect(() => {
    if (!ctx) return;
    const wanted = key.split(",");
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => refreshRef.current(), delayMs);
    };
    const unsubscribe = ctx.subscribe((event) => {
      if (event.type === "reconnected") {
        schedule();
        return;
      }
      if (event.type !== "data.changed") return;
      const changed = (event.topics as string[] | undefined) ?? [];
      if (wanted.some((topic) => changed.includes(topic))) schedule();
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [ctx, key, delayMs]);
}
