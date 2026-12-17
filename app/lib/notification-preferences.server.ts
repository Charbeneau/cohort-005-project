import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
  type NotificationChannel,
} from "~/lib/notification-catalogue";
import type {
  NotificationPerson,
  NotificationPreferences,
  Notifications,
} from "~/lib/notifications.server";

// ─── User sync and Notification preferences ───
// Cadence keeps the vendor's copy of each person current (name, email,
// avatar) and owns the default preferences: the vendor's environment default
// can only be set in its dashboard, so Cadence writes the defaults itself.

const CHANNELS: readonly NotificationChannel[] = ["feed"];

/** Everything on, except Enrollments, which an Instructor opts in to. */
export function defaultPreference(
  category: NotificationCategory,
  _channel: NotificationChannel
): boolean {
  return category !== "enrollments";
}

/** Every category × channel switch, as the person would receive today. */
export type EffectivePreferences = Record<
  NotificationCategory,
  Record<NotificationChannel, boolean>
>;

/**
 * Sends the person's details, then writes the default for every category ×
 * channel they have nothing stored for, so choices they've made are left
 * alone. Best effort: a failure is logged and never fails the action.
 */
export async function syncUser(
  notifications: Notifications,
  person: NotificationPerson
): Promise<void> {
  try {
    await notifications.syncUser(person);

    const stored = await notifications.getPreferences(person.id);
    const merged = structuredClone(stored);
    let missingAny = false;
    for (const category of NOTIFICATION_CATEGORIES) {
      const channels = { ...merged[category] };
      for (const channel of CHANNELS) {
        if (channels[channel] === undefined) {
          channels[channel] = defaultPreference(category, channel);
          missingAny = true;
        }
      }
      merged[category] = channels;
    }
    if (missingAny) await notifications.setPreferences(person.id, merged);
  } catch (error) {
    console.error(`[notifications] syncing user ${person.id} failed`, error);
  }
}

/**
 * The person's preferences for every category × channel: what they've
 * stored, and the default for anything they haven't. Throws if the vendor
 * can't be read.
 */
export async function getNotificationPreferences(
  notifications: Notifications,
  userId: number
): Promise<EffectivePreferences> {
  const stored = await notifications.getPreferences(userId);
  return effective(stored);
}

function effective(stored: NotificationPreferences): EffectivePreferences {
  const channelsOf = (category: NotificationCategory) => ({
    feed: stored[category]?.feed ?? defaultPreference(category, "feed"),
  });
  return {
    "refund-request-updates": channelsOf("refund-request-updates"),
    "open-refund-requests": channelsOf("open-refund-requests"),
    "seat-claims": channelsOf("seat-claims"),
    enrollments: channelsOf("enrollments"),
    "discussion-questions": channelsOf("discussion-questions"),
    "discussion-replies": channelsOf("discussion-replies"),
  };
}

/**
 * Turns one category × channel on or off. The vendor replaces the whole set
 * on write, so this reads what's stored and merges the one change in, leaving
 * everything else as it was. Throws if it can't be saved, so the caller can
 * tell the person and put the switch back.
 */
export async function changeNotificationPreference(
  notifications: Notifications,
  userId: number,
  category: NotificationCategory,
  channel: NotificationChannel,
  enabled: boolean
): Promise<void> {
  const stored = await notifications.getPreferences(userId);
  await notifications.setPreferences(userId, {
    ...stored,
    [category]: { ...stored[category], [channel]: enabled },
  });
}
