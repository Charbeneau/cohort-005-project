import { useState } from "react";
import { useNavigate } from "react-router";
import { Popover } from "radix-ui";
import { Bell } from "lucide-react";
import { NotificationRow } from "~/components/notification-row";
import { useNotificationFeed } from "~/components/use-notification-feed";
import type { NotificationFeedConnection } from "~/lib/notification-feed";
import { presentNotification } from "~/lib/notification-presenter";

function badgeLabel(unseen: number) {
  return unseen > 9 ? "9+" : String(unseen);
}

/**
 * The bell in the sidebar header: a red badge counting unseen Notifications,
 * and a popover beside the sidebar listing the Notification Feed, newest
 * first. Updates live.
 */
export function NotificationBell({
  connection,
}: {
  connection: NotificationFeedConnection | null;
}) {
  const { state } = useNotificationFeed(connection);
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const rows = state.notifications.flatMap((notification) => {
    const row = presentNotification(notification);
    return row ? [{ notification, row }] : [];
  });

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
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
          </div>
          <ul className="flex-1 overflow-y-auto">
            {rows.map(({ notification, row }) => (
              <NotificationRow
                key={notification.id}
                row={row}
                sentAt={notification.sentAt}
                onOpen={() => {
                  if (!row.href) return;
                  setOpen(false);
                  navigate(row.href);
                }}
              />
            ))}
          </ul>
          {rows.length === 0 && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {state.loading ? "Loading…" : "You're all caught up."}
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
