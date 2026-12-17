// ─── Notification catalogue ───
// The kinds of Notification Cadence sends, the preference categories they
// belong to, and the channels a person can receive them on. These are
// Cadence's names; only the adapters map them to a vendor's keys.
//
// Shared by the server (triggering) and the browser (presenting the
// Notification Feed), so this module must stay free of server-only imports.

export const NOTIFICATION_KINDS = [
  "refund-request-confirmed",
  "refund-request-approved",
  "refund-request-declined",
  "open-refund-request",
  "seat-claimed",
  "new-enrollment",
  "discussion-question",
  "discussion-reply",
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export function isNotificationKind(value: string): value is NotificationKind {
  return NOTIFICATION_KINDS.some((kind) => kind === value);
}

export const NOTIFICATION_CATEGORIES = [
  "refund-request-updates",
  "open-refund-requests",
  "seat-claims",
  "enrollments",
  "discussion-questions",
  "discussion-replies",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const CATEGORY_OF_KIND: Record<NotificationKind, NotificationCategory> =
  {
    "refund-request-confirmed": "refund-request-updates",
    "refund-request-approved": "refund-request-updates",
    "refund-request-declined": "refund-request-updates",
    "open-refund-request": "open-refund-requests",
    "seat-claimed": "seat-claims",
    "new-enrollment": "enrollments",
    "discussion-question": "discussion-questions",
    "discussion-reply": "discussion-replies",
  };

/** Only the Notification Feed exists in v1; email is expected to follow. */
export type NotificationChannel = "feed";

/**
 * The snapshot a Notification carries so a row can render without asking
 * Cadence again. Kept flat: the feed drops nested objects and arrays.
 */
export type NotificationData = Record<string, string | number | boolean | null>;
