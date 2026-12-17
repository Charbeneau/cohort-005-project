import {
  isNotificationKind,
  type NotificationData,
} from "~/lib/notification-catalogue";
import type { FeedNotification } from "~/lib/notification-feed";

// ─── Notification row presenter ───
// Turns one Notification from the feed into what its row shows. Pure, so the
// copy and link targets are tested here and the components only render.
// Each catalogue kind gets a case as its ticket lands; until then a kind
// presents as null and its row is left out.

export type NotificationIcon = "discussion" | "refund" | "team" | "enrollment";

export type NotificationAvatar =
  | { type: "actor"; name: string; avatarUrl: string | null }
  /** Notifications from Cadence itself show the Cadence "C". */
  | { type: "cadence" };

export type NotificationRow = {
  title: string;
  snippet: string;
  /** Where it happened, e.g. the lesson title. */
  context: string;
  icon: NotificationIcon;
  avatar: NotificationAvatar;
  /** The most specific place to go, or null when there's nowhere to go. */
  href: string | null;
  unread: boolean;
};

function text(data: NotificationData, key: string): string | null {
  const value = data[key];
  return typeof value === "string" ? value : null;
}

function id(data: NotificationData, key: string): number | null {
  const value = data[key];
  return typeof value === "number" ? value : null;
}

function avatarOf(notification: FeedNotification): NotificationAvatar {
  return notification.actor
    ? { type: "actor", ...notification.actor }
    : { type: "cadence" };
}

function presentDiscussionReply(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseSlug = text(data, "courseSlug");
  const lessonId = id(data, "lessonId");
  const commentId = id(data, "commentId");
  const lessonTitle = text(data, "lessonTitle");
  const snippet = text(data, "snippet");
  if (
    courseSlug === null ||
    lessonId === null ||
    commentId === null ||
    lessonTitle === null ||
    snippet === null
  ) {
    return null;
  }

  return {
    title: `${notification.actor?.name ?? "Someone"} replied to your Discussion Question`,
    snippet,
    context: lessonTitle,
    icon: "discussion",
    avatar: avatarOf(notification),
    href: `/courses/${courseSlug}/lessons/${lessonId}#comment-${commentId}`,
    unread: notification.readAt === null,
  };
}

function presentDiscussionQuestion(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseSlug = text(data, "courseSlug");
  const lessonId = id(data, "lessonId");
  const commentId = id(data, "commentId");
  const lessonTitle = text(data, "lessonTitle");
  const snippet = text(data, "snippet");
  if (
    courseSlug === null ||
    lessonId === null ||
    commentId === null ||
    lessonTitle === null ||
    snippet === null
  ) {
    return null;
  }

  return {
    title: `${notification.actor?.name ?? "Someone"} asked a Discussion Question`,
    snippet,
    context: lessonTitle,
    icon: "discussion",
    avatar: avatarOf(notification),
    href: `/courses/${courseSlug}/lessons/${lessonId}#comment-${commentId}`,
    unread: notification.readAt === null,
  };
}

function seatsLeftText(seatsLeft: number): string {
  if (seatsLeft === 0) return "No Seats left";
  return seatsLeft === 1 ? "1 Seat left" : `${seatsLeft} Seats left`;
}

function presentSeatClaimed(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseTitle = text(data, "courseTitle");
  const seatsLeft = id(data, "seatsLeft");
  if (courseTitle === null || seatsLeft === null) return null;

  return {
    title: `${notification.actor?.name ?? "Someone"} claimed a Seat`,
    snippet: seatsLeftText(seatsLeft),
    context: courseTitle,
    icon: "team",
    avatar: avatarOf(notification),
    href: "/team",
    unread: notification.readAt === null,
  };
}

export function presentNotification(
  notification: FeedNotification
): NotificationRow | null {
  if (!isNotificationKind(notification.kind)) return null;

  switch (notification.kind) {
    case "discussion-reply":
      return presentDiscussionReply(notification);
    case "seat-claimed":
      return presentSeatClaimed(notification);
    case "refund-request-confirmed":
    case "refund-request-approved":
    case "refund-request-declined":
    case "open-refund-request":
    case "new-enrollment":
      return null;
    case "discussion-question":
      return presentDiscussionQuestion(notification);
  }
}
