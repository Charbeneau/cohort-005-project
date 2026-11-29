// PROTOTYPE, throwaway. Answers "What does the Notification Feed look like in
// Cadence?" (Charbeneau/cohort-005-project#33).
//
// Plan: three variants of the Notification Feed mounted in the real app layout,
// switchable via ?variant=A|B|C and the floating bar.
//   A  Bell popover:     top bar bell, badge = UNSEEN, opening marks all seen
//   B  Sidebar + drawer: sidebar entry, badge = UNREAD, right drawer, Unread/All tabs
//   C  Feed page + banner: unmissable banner on every page + a full Feed page
// Data is an in-memory fixture shaped like Knock's feed (seen_at / read_at /
// meta counts). Seen/read changes stay in memory, never reach Knock.
import { useMemo, useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import {
  Bell,
  BellDot,
  Check,
  CheckCheck,
  MessageSquare,
  Receipt,
  UserPlus,
  Armchair,
  X,
  Trash2,
} from "lucide-react";
import { cn } from "~/lib/utils";
import { UserAvatar } from "~/components/user-avatar";
import type {
  FeedEntry,
  FeedResponse,
  NotificationKind,
} from "~/lib/notification-feed-prototype.server";

// ---------- shared state (what the Knock feed + batch endpoints would do) ----------

const selfReadKinds: NotificationKind[] = ["refund-approved", "refund-declined"];

export function usePrototypeFeed(initial: FeedResponse, userId: number | null) {
  const [entries, setEntries] = useState(initial.entries);
  // Reset only when the DevUI user changes, not on every loader revalidation.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setEntries(initial.entries), [userId]);
  const now = () => new Date().toISOString();
  const patch = (ids: string[], f: (e: FeedEntry) => FeedEntry) =>
    setEntries((es) => es.map((e) => (ids.includes(e.id) ? f(e) : e)));
  return {
    entries,
    meta: {
      unread_count: entries.filter((e) => !e.read_at).length,
      unseen_count: entries.filter((e) => !e.seen_at).length,
      total_count: entries.length,
    },
    // Decision (#33): Refund Request approved/declined need no action, so
    // seeing them also reads them.
    markSeen: (ids: string[]) =>
      patch(ids, (e) => ({
        ...e,
        seen_at: e.seen_at ?? now(),
        read_at: e.read_at ?? (selfReadKinds.includes(e.kind) ? now() : null),
      })),
    markRead: (ids: string[]) =>
      patch(ids, (e) => ({ ...e, seen_at: e.seen_at ?? now(), read_at: e.read_at ?? now() })),
    markUnread: (ids: string[]) => patch(ids, (e) => ({ ...e, read_at: null })),
  };
}
export type Feed = ReturnType<typeof usePrototypeFeed>;

function timeAgo(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}

const kindIcon: Record<NotificationKind, React.ReactNode> = {
  "refund-approved": <Receipt className="size-3.5" />,
  "refund-declined": <Receipt className="size-3.5" />,
  "open-refund-request": <Receipt className="size-3.5" />,
  "seat-claimed": <Armchair className="size-3.5" />,
  "new-enrollment": <UserPlus className="size-3.5" />,
  "discussion-question": <MessageSquare className="size-3.5" />,
  "discussion-reply": <MessageSquare className="size-3.5" />,
};

function Badge({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold leading-5 text-white",
        className
      )}
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}

function Who({ e }: { e: FeedEntry }) {
  if (e.actor) return <UserAvatar name={e.actor.name} avatarUrl={e.actor.avatarUrl} />;
  return (
    <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
      C
    </div>
  );
}

function useOpen(feed: Feed) {
  const navigate = useNavigate();
  return (e: FeedEntry) => {
    feed.markRead([e.id]);
    if (e.href) navigate(e.href);
  };
}

// ---------- Variant A: bell popover in a top bar ----------

export function VariantATopBar({ feed }: { feed: Feed }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const openEntry = useOpen(feed);

  useEffect(() => {
    if (!open) return;
    feed.markSeen(feed.entries.filter((e) => !e.seen_at).map((e) => e.id));
    const close = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <div className="sticky top-0 z-40 flex h-14 items-center justify-end border-b bg-background/90 px-6 backdrop-blur">
      <div ref={ref} className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          className="relative rounded-full p-2 hover:bg-accent"
          aria-label="Notifications"
        >
          {feed.meta.unseen_count ? <BellDot className="size-5" /> : <Bell className="size-5" />}
          <Badge count={feed.meta.unseen_count} className="absolute -right-0.5 -top-0.5" />
        </button>
        {open && (
          <div className="absolute right-0 mt-2 w-96 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="font-semibold">Notifications</span>
              <button
                className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
                disabled={!feed.meta.unread_count}
                onClick={() => feed.markRead(feed.entries.map((e) => e.id))}
              >
                Mark all as read
              </button>
            </div>
            <ul className="max-h-[28rem] divide-y overflow-y-auto">
              {feed.entries.length === 0 && (
                <li className="p-8 text-center text-sm text-muted-foreground">You're all caught up.</li>
              )}
              {feed.entries.map((e) => (
                <li key={e.id}>
                  <button
                    onClick={() => openEntry(e)}
                    disabled={!e.href}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left hover:bg-accent disabled:cursor-default",
                      !e.read_at && "bg-blue-50 dark:bg-blue-950/40"
                    )}
                  >
                    <Who e={e} />
                    <div className="min-w-0 flex-1">
                      <div className={cn("text-sm", !e.read_at && "font-semibold")}>{e.title}</div>
                      {e.deleted ? (
                        <div className="flex items-center gap-1 text-xs italic text-muted-foreground">
                          <Trash2 className="size-3" /> This question was deleted
                        </div>
                      ) : (
                        e.body && <div className="line-clamp-2 text-xs text-muted-foreground">{e.body}</div>
                      )}
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {e.context} · {timeAgo(e.inserted_at)}
                      </div>
                    </div>
                    {!e.read_at && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Variant B: sidebar entry + right drawer ----------

export function VariantBSidebarEntry({ feed, onOpen }: { feed: Feed; onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
    >
      <Bell className="size-4" />
      <span className="flex-1 text-left">Notifications</span>
      <Badge count={feed.meta.unread_count} />
    </button>
  );
}

export function VariantBDrawer({ feed, open, onClose }: { feed: Feed; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<"unread" | "all">("unread");
  const openEntry = useOpen(feed);
  const shown = feed.entries.filter((e) => tab === "all" || !e.read_at);
  const dayAgo = Date.now() - 24 * 60 * 60_000;
  const groups = [
    { label: "Today", items: shown.filter((e) => new Date(e.inserted_at).getTime() >= dayAgo) },
    { label: "Earlier", items: shown.filter((e) => new Date(e.inserted_at).getTime() < dayAgo) },
  ].filter((g) => g.items.length);

  if (!open) return null;
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/20" onClick={onClose} />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-[28rem] flex-col border-l bg-background shadow-2xl">
        <div className="flex h-14 items-center justify-between border-b px-5">
          <span className="text-lg font-semibold">Notifications</span>
          <button onClick={onClose} className="rounded p-1 hover:bg-accent" aria-label="Close">
            <X className="size-4" />
          </button>
        </div>
        <div className="flex items-center gap-1 border-b px-5 py-2">
          {(["unread", "all"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-full px-3 py-1 text-sm capitalize",
                tab === t ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent"
              )}
            >
              {t} {t === "unread" ? `(${feed.meta.unread_count})` : ""}
            </button>
          ))}
          <button
            className="ml-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
            disabled={!feed.meta.unread_count}
            onClick={() => feed.markRead(feed.entries.map((e) => e.id))}
          >
            <CheckCheck className="size-3.5" /> Mark all read
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {groups.length === 0 && (
            <div className="p-10 text-center text-sm text-muted-foreground">
              {tab === "unread" ? "No unread Notifications." : "No Notifications yet."}
            </div>
          )}
          {groups.map((g) => (
            <section key={g.label}>
              <div className="bg-muted/50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {g.label}
              </div>
              {g.items.map((e) => (
                <div key={e.id} className="group flex items-start gap-3 border-b px-5 py-3">
                  <div className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    {kindIcon[e.kind]}
                  </div>
                  <button
                    className="min-w-0 flex-1 text-left disabled:cursor-default"
                    onClick={() => openEntry(e)}
                    disabled={!e.href}
                  >
                    <div className="flex items-baseline gap-2">
                      <span className={cn("text-sm", !e.read_at ? "font-semibold" : "text-muted-foreground")}>
                        {e.title}
                      </span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(e.inserted_at)}</span>
                    </div>
                    <div className="truncate text-xs text-muted-foreground">{e.context}</div>
                    {e.deleted ? (
                      <div className="mt-1 text-xs italic text-muted-foreground">Deleted by its author</div>
                    ) : (
                      e.body && (
                        <div className="mt-1 rounded border-l-2 border-muted-foreground/30 pl-2 text-xs text-muted-foreground">
                          {e.body}
                        </div>
                      )
                    )}
                  </button>
                  <button
                    title={e.read_at ? "Mark unread" : "Mark read"}
                    onClick={() => (e.read_at ? feed.markUnread([e.id]) : feed.markRead([e.id]))}
                    className="rounded p-1 text-muted-foreground opacity-0 hover:bg-accent group-hover:opacity-100"
                  >
                    {e.read_at ? <span className="block size-2 rounded-full border border-blue-600" /> : <Check className="size-3.5" />}
                  </button>
                </div>
              ))}
            </section>
          ))}
        </div>
      </aside>
    </>
  );
}

// ---------- Variant C: banner on every page + full Feed page ----------

export function VariantCSidebarEntry({ feed }: { feed: Feed }) {
  const [params, setParams] = useSearchParams();
  const active = params.get("feed") === "open";
  return (
    <button
      onClick={() =>
        setParams((p) => {
          p.set("feed", "open");
          return p;
        })
      }
      className={cn(
        "flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-accent text-sidebar-accent-foreground"
          : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      )}
    >
      <Bell className="size-4" />
      <span className="flex-1 text-left">Notifications</span>
      <Badge count={feed.meta.unread_count} />
    </button>
  );
}

export function VariantCBanner({ feed }: { feed: Feed }) {
  const [, setParams] = useSearchParams();
  const unseen = feed.entries.filter((e) => !e.seen_at);
  if (unseen.length === 0) return null;
  return (
    <div className="sticky top-0 z-30 flex items-center gap-4 border-b border-amber-300 bg-amber-50 px-6 py-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
      <BellDot className="size-5 shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <span className="font-semibold">
          {unseen.length} new Notification{unseen.length > 1 ? "s" : ""}
        </span>
        <span className="text-amber-900/80 dark:text-amber-200/80">
          {" "}
          · {unseen.slice(0, 2).map((e) => e.title).join(" · ")}
          {unseen.length > 2 ? ` · +${unseen.length - 2} more` : ""}
        </span>
      </div>
      <button
        className="rounded-md bg-amber-900 px-3 py-1.5 text-sm font-medium text-amber-50 hover:bg-amber-800"
        onClick={() =>
          setParams((p) => {
            p.set("feed", "open");
            return p;
          })
        }
      >
        View
      </button>
      <button
        className="rounded p-1 hover:bg-amber-200/60 dark:hover:bg-amber-900"
        title="Dismiss (marks them seen, not read)"
        onClick={() => feed.markSeen(unseen.map((e) => e.id))}
      >
        <X className="size-4" />
      </button>
    </div>
  );
}

const filterLabels: { key: string; label: string; kinds: NotificationKind[] }[] = [
  { key: "all", label: "All", kinds: [] },
  { key: "discussion", label: "Discussions", kinds: ["discussion-question", "discussion-reply"] },
  { key: "refunds", label: "Refunds", kinds: ["refund-approved", "refund-declined", "open-refund-request"] },
  { key: "people", label: "Enrollments & Seats", kinds: ["new-enrollment", "seat-claimed"] },
];

export function VariantCPage({ feed }: { feed: Feed }) {
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    feed.markSeen(feed.entries.filter((e) => !e.seen_at).map((e) => e.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const available = filterLabels.filter(
    (f) => f.key === "all" || feed.entries.some((e) => f.kinds.includes(e.kind))
  );
  const shown = useMemo(() => {
    const f = filterLabels.find((x) => x.key === filter)!;
    return feed.entries.filter((e) => filter === "all" || f.kinds.includes(e.kind));
  }, [feed.entries, filter]);
  const selected = feed.entries.find((e) => e.id === selectedId) ?? null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-end justify-between border-b px-8 pb-4 pt-8">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {feed.meta.unread_count} unread of {feed.meta.total_count}
          </p>
        </div>
        <button
          className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-40"
          disabled={!feed.meta.unread_count}
          onClick={() => feed.markRead(feed.entries.map((e) => e.id))}
        >
          <CheckCheck className="size-4" /> Mark all read
        </button>
      </div>
      <div className="flex gap-2 border-b px-8 py-2">
        {available.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={cn(
              "rounded-md px-3 py-1 text-sm",
              filter === f.key ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ul className="overflow-y-auto border-r">
          {shown.map((e) => (
            <li key={e.id}>
              <button
                onClick={() => {
                  setSelectedId(e.id);
                  feed.markRead([e.id]);
                }}
                className={cn(
                  "flex w-full items-start gap-3 border-b px-6 py-4 text-left hover:bg-accent/60",
                  selectedId === e.id && "bg-accent",
                  !e.read_at && "border-l-4 border-l-blue-600"
                )}
              >
                <Who e={e} />
                <div className="min-w-0 flex-1">
                  <div className={cn("truncate text-sm", !e.read_at && "font-semibold")}>{e.title}</div>
                  <div className="truncate text-xs text-muted-foreground">{e.context}</div>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(e.inserted_at)}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="overflow-y-auto p-8">
          {!selected ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Select a Notification
            </div>
          ) : (
            <div className="max-w-xl space-y-4">
              <div className="flex items-center gap-3">
                <Who e={selected} />
                <div>
                  <div className="font-semibold">{selected.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {selected.context} · {new Date(selected.inserted_at).toLocaleString()}
                  </div>
                </div>
              </div>
              {selected.deleted ? (
                <div className="flex items-center gap-2 rounded-md border border-dashed p-4 text-sm italic text-muted-foreground">
                  <Trash2 className="size-4" /> This Discussion Question was deleted by its author.
                </div>
              ) : (
                selected.body && <blockquote className="rounded-md bg-muted p-4 text-sm">{selected.body}</blockquote>
              )}
              <div className="flex gap-2">
                {selected.href && (
                  <button
                    className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                    onClick={() => navigate(selected.href!)}
                  >
                    Open
                  </button>
                )}
                <button
                  className="rounded-md border px-4 py-2 text-sm hover:bg-accent"
                  onClick={() => feed.markUnread([selected.id])}
                >
                  Mark unread
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- A-family paging variants (100 Notifications) ----------
// Knock's feed pages by cursor (after/before, page_size 1-50). meta counts
// are feed-wide, so the badge is right however few pages are loaded.

const FAKE_LATENCY = 350;

function useCursorPager(entries: FeedEntry[], pageSize: number) {
  const [loaded, setLoaded] = useState(pageSize);
  const [loading, setLoading] = useState(false);
  const hasMore = loaded < entries.length;
  return {
    visible: entries.slice(0, loaded),
    loaded: Math.min(loaded, entries.length),
    hasMore,
    loading,
    loadMore() {
      if (loading || !hasMore) return;
      setLoading(true);
      setTimeout(() => {
        setLoaded((l) => l + pageSize);
        setLoading(false);
      }, FAKE_LATENCY);
    },
    reset() {
      setLoaded(pageSize);
    },
  };
}

function ARow({ e, onOpen, onMarkRead }: { e: FeedEntry; onOpen: (e: FeedEntry) => void; onMarkRead?: (e: FeedEntry) => void }) {
  return (
    <li
      className={cn(
        "flex items-start gap-3 px-4 py-3 hover:bg-accent",
        !e.read_at && "bg-blue-50 dark:bg-blue-950/40"
      )}
    >
      <button onClick={() => onOpen(e)} className="flex min-w-0 flex-1 gap-3 text-left">
        <Who e={e} />
        <div className="min-w-0 flex-1">
          <div className={cn("text-sm", !e.read_at && "font-semibold")}>{e.title}</div>
          {e.body && <div className="line-clamp-2 text-xs text-muted-foreground">{e.body}</div>}
          <div className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span className="inline-flex size-4 shrink-0 items-center justify-center rounded bg-muted [&_svg]:size-2.5">
              {kindIcon[e.kind]}
            </span>
            <span className="truncate">
              {e.context} · {timeAgo(e.inserted_at)}
            </span>
          </div>
        </div>
      </button>
      {!e.read_at && onMarkRead && (
        <button
          onClick={() => onMarkRead(e)}
          title="Mark as read"
          aria-label="Mark as read"
          className="group mt-1 flex size-5 shrink-0 items-center justify-center rounded-full hover:bg-blue-100 dark:hover:bg-blue-900"
        >
          <span className="size-2 rounded-full bg-blue-600 group-hover:hidden" />
          <Check className="hidden size-3.5 text-blue-700 group-hover:block dark:text-blue-300" />
        </button>
      )}
      {!e.read_at && !onMarkRead && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-600" />}
    </li>
  );
}

function ABell({
  feed,
  children,
  header,
}: {
  feed: Feed;
  children: (close: () => void) => React.ReactNode;
  header?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    feed.markSeen(feed.entries.filter((e) => !e.seen_at).map((e) => e.id)); // = feedClient.markAllAsSeen()
    const close = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <div className="sticky top-0 z-40 flex h-14 items-center justify-end border-b bg-background/90 px-6 backdrop-blur">
      <div ref={ref} className="relative">
        <button
          onClick={() => setOpen((o) => !o)}
          className="relative rounded-full p-2 hover:bg-accent"
          aria-label="Notifications"
        >
          {feed.meta.unseen_count ? <BellDot className="size-5" /> : <Bell className="size-5" />}
          <Badge count={feed.meta.unseen_count} className="absolute -right-0.5 -top-0.5" />
        </button>
        {open && (
          <div className="absolute right-0 mt-2 flex max-h-[32rem] w-96 flex-col overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-xl">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="font-semibold">Notifications</span>
              <button
                className="text-sm font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline disabled:opacity-60"
                disabled={!feed.meta.unread_count}
                title="Feed-wide: needs a Cadence server action calling Knock's bulk endpoint"
                onClick={() => feed.markRead(feed.entries.map((e) => e.id))}
              >
                Mark all as read
              </button>
            </div>
            {header}
            {children(() => setOpen(false))}
          </div>
        )}
      </div>
    </div>
  );
}

// A2: "Load older" button, 20 per page
export function VariantA2LoadMore({ feed }: { feed: Feed }) {
  const pager = useCursorPager(feed.entries, 20);
  const openEntry = useOpen(feed);
  return (
    <ABell feed={feed}>
      {() => (
        <ul className="flex-1 divide-y overflow-y-auto">
          {pager.visible.map((e) => (
            <ARow key={e.id} e={e} onOpen={openEntry} onMarkRead={(x) => feed.markRead([x.id])} />
          ))}
          <li className="p-3 text-center">
            {pager.hasMore ? (
              <button
                onClick={pager.loadMore}
                disabled={pager.loading}
                className="w-full rounded-md border py-2 text-sm hover:bg-accent disabled:opacity-60"
              >
                {pager.loading ? "Loading…" : "Load older Notifications"}
              </button>
            ) : (
              <span className="text-xs text-muted-foreground">That's everything.</span>
            )}
            <div className="mt-2 text-[11px] text-muted-foreground">
              Showing {pager.loaded} of {feed.meta.total_count}
            </div>
          </li>
        </ul>
      )}
    </ABell>
  );
}

// A3: infinite scroll + Unread/All toggle (Knock `status` filter)
export function VariantA3Infinite({ feed }: { feed: Feed }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  // Freeze the unread list on toggle, so rows don't vanish as you click them.
  const [unreadSnapshot, setUnreadSnapshot] = useState<string[]>([]);
  const source = unreadOnly ? feed.entries.filter((e) => unreadSnapshot.includes(e.id)) : feed.entries;
  const pager = useCursorPager(source, 20);
  const openEntry = useOpen(feed);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((xs) => xs[0].isIntersecting && pager.loadMore());
    io.observe(el);
    return () => io.disconnect();
  });

  const toggle = (u: boolean) => {
    setUnreadOnly(u);
    if (u) setUnreadSnapshot(feed.entries.filter((e) => !e.read_at).map((e) => e.id));
    pager.reset();
  };

  return (
    <ABell
      feed={feed}
      header={
        <div className="flex gap-1 border-b px-4 py-2">
          {[false, true].map((u) => (
            <button
              key={String(u)}
              onClick={() => toggle(u)}
              className={cn(
                "rounded-full px-3 py-0.5 text-xs",
                unreadOnly === u ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent"
              )}
            >
              {u ? `Unread (${feed.meta.unread_count})` : "All"}
            </button>
          ))}
        </div>
      }
    >
      {() => (
        <ul className="flex-1 divide-y overflow-y-auto">
          {pager.visible.length === 0 && (
            <li className="p-8 text-center text-sm text-muted-foreground">You're all caught up.</li>
          )}
          {pager.visible.map((e) => (
            <ARow key={e.id} e={e} onOpen={openEntry} />
          ))}
          {pager.hasMore && (
            <li ref={sentinel} className="p-3 text-center text-xs text-muted-foreground">
              Loading…
            </li>
          )}
          {!pager.hasMore && pager.visible.length > 0 && (
            <li className="p-3 text-center text-xs text-muted-foreground">That's everything.</li>
          )}
        </ul>
      )}
    </ABell>
  );
}

// A4: popover shows the newest 8, "View all" opens a full page with Newer/Older
export function VariantA4Preview({ feed }: { feed: Feed }) {
  const [, setParams] = useSearchParams();
  const openEntry = useOpen(feed);
  return (
    <ABell feed={feed}>
      {(close) => (
        <>
          <ul className="flex-1 divide-y overflow-y-auto">
            {feed.entries.slice(0, 8).map((e) => (
              <ARow key={e.id} e={e} onOpen={openEntry} />
            ))}
          </ul>
          <button
            className="border-t py-3 text-sm font-medium text-primary hover:bg-accent"
            onClick={() => {
              close();
              setParams((p) => {
                p.set("feed", "open");
                return p;
              });
            }}
          >
            View all {feed.meta.total_count} Notifications →
          </button>
        </>
      )}
    </ABell>
  );
}

export function VariantA4Page({ feed }: { feed: Feed }) {
  const PAGE = 25;
  const [page, setPage] = useState(0); // stands in for before/after cursors
  const openEntry = useOpen(feed);
  const rows = feed.entries.slice(page * PAGE, page * PAGE + PAGE);
  const last = Math.max(Math.ceil(feed.entries.length / PAGE) - 1, 0);
  return (
    <div className="mx-auto max-w-2xl px-6 py-8">
      <div className="mb-4 flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            {feed.meta.unread_count} unread of {feed.meta.total_count}
          </p>
        </div>
        <button
          className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-accent disabled:opacity-40"
          disabled={!feed.meta.unread_count}
          onClick={() => feed.markRead(feed.entries.map((e) => e.id))}
        >
          <CheckCheck className="size-4" /> Mark all read
        </button>
      </div>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {rows.map((e) => (
          <ARow key={e.id} e={e} onOpen={openEntry} />
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between text-sm">
        <button
          className="rounded-md border px-3 py-1.5 hover:bg-accent disabled:opacity-40"
          disabled={page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          ← Newer
        </button>
        <span className="text-muted-foreground">
          {page * PAGE + 1}–{Math.min(page * PAGE + PAGE, feed.entries.length)} of {feed.meta.total_count}
        </span>
        <button
          className="rounded-md border px-3 py-1.5 hover:bg-accent disabled:opacity-40"
          disabled={page >= last}
          onClick={() => setPage((p) => p + 1)}
        >
          Older →
        </button>
      </div>
    </div>
  );
}

// Sidebar links drop ?variant=, so remember the last choice.
export function usePrototypeVariant(param: string | null) {
  const [stored, setStored] = useState("A");
  useEffect(() => {
    if (param) localStorage.setItem("proto-notification-variant", param);
    else setStored(localStorage.getItem("proto-notification-variant") ?? "A");
  }, [param]);
  return param ?? stored;
}

export const variantNames = {
  A: "Bell popover",
  B: "Sidebar + drawer",
  C: "Banner + Feed page",
  A2: "Bell · 100 · Load older",
  A3: "Bell · 100 · Infinite scroll",
  A4: "Bell · 100 · Preview + View all",
};
