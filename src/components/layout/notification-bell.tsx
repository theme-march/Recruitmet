"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardIcon } from "@/components/layout/dashboard-icon";
import { meKey } from "@/lib/queries/me";

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  type: string;
  priority: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
};
type NotificationsResponse = { data: NotificationRow[]; unreadCount: number };

const notificationsKey = ["notifications", "bell"] as const;

function timeAgo(iso: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

let audioCtx: AudioContext | null = null;
function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  return audioCtx;
}

/** Soft two-tone chime synthesized with Web Audio (no audio asset needed). */
function playNotificationSound() {
  const ctx = getAudioContext();
  if (!ctx || ctx.state === "suspended") {
    // Browsers block audio until the user has interacted with the page.
    void ctx?.resume().catch(() => undefined);
    if (!ctx || ctx.state !== "running") return;
  }
  const now = ctx.currentTime;
  [880, 1318.5].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = now + i * 0.16;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  });
}

export function NotificationBell({ badgeOverride }: { badgeOverride?: number }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const queryClient = useQueryClient();

  const query = useQuery<NotificationsResponse>({
    queryKey: notificationsKey,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/notifications?pageSize=30", { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Could not load notifications.");
      return response.json();
    },
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: notificationsKey });
    void queryClient.invalidateQueries({ queryKey: meKey });
  };

  const markRead = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
      if (!response.ok) throw new Error("Could not mark as read.");
    },
    onSuccess: refresh,
  });
  const markAllRead = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/notifications/read-all", { method: "POST" });
      if (!response.ok) throw new Error("Could not mark all as read.");
    },
    onSuccess: refresh,
  });

  useEffect(() => {
    if (!open) return;
    void queryClient.invalidateQueries({ queryKey: notificationsKey });
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, queryClient]);

  // Unlock audio on the first user gesture so later alerts are allowed to play.
  useEffect(() => {
    const unlock = () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Chime when an unread notification we haven't seen before arrives.
  const seenIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    const list = query.data?.data;
    if (!list) return;
    const unreadIds = list.filter((row) => !row.readAt).map((row) => row.id);
    if (seenIds.current === null) {
      seenIds.current = new Set(unreadIds); // first load: don't beep for existing items
      return;
    }
    const hasNew = unreadIds.some((id) => !seenIds.current!.has(id));
    unreadIds.forEach((id) => seenIds.current!.add(id));
    if (hasNew) playNotificationSound();
  }, [query.data]);

  const rows = query.data?.data ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;
  const badge = badgeOverride ?? unreadCount;
  const shown = filter === "unread" ? rows.filter((row) => !row.readAt) : rows;

  const openItem = (row: NotificationRow) => {
    if (!row.readAt) markRead.mutate(row.id);
    setOpen(false);
    if (row.actionUrl && row.actionUrl.startsWith("/")) router.push(row.actionUrl);
  };

  return (
    <div className="notification-bell" ref={rootRef}>
      <button
        type="button"
        className="icon notification"
        aria-label={badge > 0 ? `Notifications, ${badge} unread` : "Notifications"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <DashboardIcon name="Bell" />
        {badge > 0 && <i>{badge > 99 ? "99+" : badge}</i>}
      </button>

      {open && (
        <div className="notification-panel" role="dialog" aria-label="Notifications">
          <header>
            <b>Notifications</b>
            <div>
              <button type="button" className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All</button>
              <button type="button" className={filter === "unread" ? "on" : ""} onClick={() => setFilter("unread")}>
                Unread{unreadCount > 0 ? ` (${unreadCount})` : ""}
              </button>
            </div>
          </header>

          <ul>
            {query.isLoading && <li className="notification-empty">Loading…</li>}
            {query.isError && <li className="notification-empty">Could not load notifications.</li>}
            {!query.isLoading && !query.isError && shown.length === 0 && (
              <li className="notification-empty">
                {filter === "unread" ? "You're all caught up." : "No notifications yet."}
              </li>
            )}
            {shown.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className={`notification-item${row.readAt ? "" : " unread"}`}
                  onClick={() => openItem(row)}
                >
                  <span className={`notification-dot priority-${row.priority.toLowerCase()}`} aria-hidden="true" />
                  <span className="notification-body">
                    <strong>{row.title}</strong>
                    <small>{row.message}</small>
                    <em>{timeAgo(row.createdAt)}</em>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <footer>
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={unreadCount === 0 || markAllRead.isPending}
            >
              Mark all as read
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
