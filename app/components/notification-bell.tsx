import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Popover } from "radix-ui";
import { Bell, Settings } from "lucide-react";
import { NotificationRow } from "~/components/notification-row";
import { useNotificationFeed } from "~/components/use-notification-feed";
import {
  canLoadMore,
  type NotificationFeed,
  type NotificationFeedConnection,
  type NotificationFeedState,
} from "~/lib/notification-feed";
import { presentNotification } from "~/lib/notification-presenter";

function badgeLabel(unseen: number) {
  return unseen > 9 ? "9+" : String(unseen);
}

function reportFailure(what: string) {
  return (error: unknown) => {
    console.error(`[notifications] could not ${what}`, error);
  };
}

/**
 * An empty marker at the bottom of the list. When it scrolls into view, the
 * next older page loads; `canLoadMore` keeps requests from stacking.
 */
function LoadMoreSentinel({
  feed,
  state,
}: {
  feed: NotificationFeed;
  state: NotificationFeedState;
}) {
  const marker = useRef<HTMLLIElement>(null);
  const ready = canLoadMore(state);

  useEffect(() => {
    const element = marker.current;
    if (!element || !ready) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        feed.loadMore().catch(reportFailure("load more Notifications"));
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [feed, ready]);

  if (!state.hasMore) return null;
  return (
    <li
      ref={marker}
      className="p-3 text-center text-xs text-muted-foreground"
      aria-hidden
    >
      {state.loadingMore ? "Loading…" : "\u00a0"}
    </li>
  );
}

/**
 * The bell in the sidebar header: a red badge counting unseen Notifications,
 * and a popover beside the sidebar listing the Notification Feed, newest
 * first. Updates live. Opening it marks everything seen (not read); rows are
 * marked read by their ✓, by clicking them, or all at once from the header.
 */
export function NotificationBell({
  connection,
}: {
  connection: NotificationFeedConnection | null;
}) {
  const { feed, state } = useNotificationFeed(connection);
  const [open, setOpen] = useState(false);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next && state.unseenCount > 0) {
      feed.markAllSeen().catch(reportFailure("mark Notifications seen"));
    }
  }

  function markRead(id: string) {
    feed.markRead([id]).catch(reportFailure("mark a Notification read"));
  }
  const navigate = useNavigate();

  const rows = state.notifications.flatMap((notification) => {
    const row = presentNotification(notification);
    return row ? [{ notification, row }] : [];
  });

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        aria-label={
          state.unseenCount > 0
            ? `Notifications, ${state.unseenCount} unseen`
            : "Notifications"
        }
        className="relative rounded-md p-1.5 text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
      >
        <Bell className="size-4" />
        {state.unseenCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {badgeLabel(state.unseenCount)}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          sideOffset={16}
          className="z-50 flex max-h-[calc(100vh-1rem)] w-[26rem] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-2xl"
        >
          <div className="flex items-center gap-2 border-b bg-muted/60 px-4 py-3">
            <Bell className="size-4" />
            <span className="font-semibold">Notifications</span>
            <div className="ml-auto flex items-center gap-3">
              {state.unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    feed
                      .markAllRead()
                      .catch(reportFailure("mark all Notifications read"))
                  }
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Mark all as read
                </button>
              )}
              <Link
                to="/settings#notifications"
                onClick={() => setOpen(false)}
                aria-label="Notification settings"
                title="Notification settings"
                className="rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <Settings className="size-4" />
              </Link>
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto">
            {rows.map(({ notification, row }) => (
              <NotificationRow
                key={notification.id}
                row={row}
                sentAt={notification.sentAt}
                onMarkRead={() => markRead(notification.id)}
                onOpen={() => {
                  markRead(notification.id);
                  if (!row.href) return;
                  setOpen(false);
                  navigate(row.href);
                }}
              />
            ))}
            <LoadMoreSentinel feed={feed} state={state} />
          </ul>
          {rows.length === 0 && !state.hasMore && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {state.loading ? "Loading…" : "You're all caught up."}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
