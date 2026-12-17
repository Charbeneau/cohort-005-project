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

function presentNewEnrollment(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseId = id(data, "courseId");
  const courseTitle = text(data, "courseTitle");
  if (courseId === null || courseTitle === null) return null;

  const student =
    notification.actor?.name ?? text(data, "studentName") ?? "Someone";
  return {
    title: `${student} enrolled in ${courseTitle}`,
    snippet: "A new Student on your course",
    context: courseTitle,
    icon: "enrollment",
    avatar: avatarOf(notification),
    href: `/instructor/${courseId}/students`,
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

// ─── Refund Requests ───

function presentRefundRequestConfirmed(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseTitle = text(data, "courseTitle");
  const amount = text(data, "amount");
  if (courseTitle === null || amount === null) return null;

  return {
    title: "Your Refund Request is under review",
    snippet: `We have your Refund Request for ${amount}.`,
    context: courseTitle,
    icon: "refund",
    // Sent by Cadence itself, and there's nothing to go and look at.
    avatar: { type: "cadence" },
    href: null,
    unread: notification.readAt === null,
  };
}

function presentRefundRequestDecided(
  notification: FeedNotification,
  decision: "approved" | "declined"
): NotificationRow | null {
  const { data } = notification;
  const courseTitle = text(data, "courseTitle");
  const purchase = text(data, "purchase");
  const amount = text(data, "amount");
  const decisionNote = text(data, "decisionNote");
  const url = text(data, "url");
  if (courseTitle === null || purchase === null || amount === null) {
    return null;
  }

  const snippet =
    decision === "approved"
      ? (decisionNote ?? `${amount} is on its way back to you.`)
      : [decisionNote, "You can raise a new Refund Request."]
          .filter((part) => part !== null)
          .join(" ");

  return {
    title: `Your Refund Request was ${decision}`,
    snippet,
    context: `${courseTitle} · ${purchase}`,
    icon: "refund",
    avatar: avatarOf(notification),
    href: url,
    unread: notification.readAt === null,
  };
}

function presentOpenRefundRequest(
  notification: FeedNotification
): NotificationRow | null {
  const { data } = notification;
  const courseTitle = text(data, "courseTitle");
  const amount = text(data, "amount");
  const reason = text(data, "reason");
  if (courseTitle === null || amount === null || reason === null) return null;

  return {
    title: `${notification.actor?.name ?? "Someone"} asked for a ${amount} refund`,
    snippet: reason,
    context: courseTitle,
    icon: "refund",
    avatar: avatarOf(notification),
    href: "/admin/refunds",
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
      return presentRefundRequestConfirmed(notification);
    case "refund-request-approved":
      return presentRefundRequestDecided(notification, "approved");
    case "refund-request-declined":
      return presentRefundRequestDecided(notification, "declined");
    case "open-refund-request":
      return presentOpenRefundRequest(notification);
    case "new-enrollment":
      return presentNewEnrollment(notification);
    case "discussion-question":
      return presentDiscussionQuestion(notification);
  }
}
