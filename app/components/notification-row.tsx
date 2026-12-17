import {
  Check,
  GraduationCap,
  MessageSquare,
  Receipt,
  UsersRound,
} from "lucide-react";
import { UserAvatar } from "~/components/user-avatar";
import type {
  NotificationAvatar,
  NotificationIcon,
  NotificationRow as Row,
} from "~/lib/notification-presenter";
import { cn, formatRelativeTime } from "~/lib/utils";

const ICONS: Record<NotificationIcon, typeof MessageSquare> = {
  discussion: MessageSquare,
  refund: Receipt,
  team: UsersRound,
  enrollment: GraduationCap,
};

function Avatar({
  avatar,
  faded,
}: {
  avatar: NotificationAvatar;
  faded: boolean;
}) {
  if (avatar.type === "cadence") {
    return (
      <span
        className={cn(
          "flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground",
          faded && "opacity-60"
        )}
      >
        C
      </span>
    );
  }
  return (
    <UserAvatar
      name={avatar.name}
      avatarUrl={avatar.avatarUrl}
      className={cn("size-9", faded && "opacity-60")}
    />
  );
}

/**
 * One Notification in the popover. Renders only what the presenter says.
 * Unread rows get a ✓ that marks them read; read rows stay, faded.
 */
export function NotificationRow({
  row,
  sentAt,
  onOpen,
  onMarkRead,
}: {
  row: Row;
  sentAt: string;
  onOpen: () => void;
  onMarkRead: () => void;
}) {
  const Icon = ICONS[row.icon];
  return (
    <li className="group relative">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 py-2.5 pl-4 pr-11 text-left hover:bg-accent"
      >
        <span className="relative shrink-0">
          <Avatar avatar={row.avatar} faded={!row.unread} />
          <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-popover text-muted-foreground ring-1 ring-border">
            <Icon className="size-2.5" />
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-sm",
              row.unread && "font-semibold"
            )}
          >
            {row.title}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {row.snippet}
          </span>
          <span
            className="block truncate text-xs text-muted-foreground"
            suppressHydrationWarning
          >
            {row.context} · {formatRelativeTime(sentAt)}
          </span>
        </span>
      </button>
      {row.unread && (
        <button
          type="button"
          onClick={onMarkRead}
          aria-label="Mark as read"
          title="Mark as read"
          className="absolute right-3 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground"
        >
          <Check className="size-3.5" />
        </button>
      )}
    </li>
  );
}
