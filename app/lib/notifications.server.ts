import type {
  NotificationCategory,
  NotificationChannel,
  NotificationData,
  NotificationKind,
} from "~/lib/notification-catalogue";
import type { NotificationFeedConnection } from "~/lib/notification-feed";
import {
  knockNotifications,
  knockUserId,
  signKnockUserToken,
} from "~/lib/notifications-knock.server";
import { loadKnockEnv } from "~/lib/knock-env.server";
import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { users } from "~/db/schema";

export type {
  NotificationCategory,
  NotificationChannel,
  NotificationData,
  NotificationKind,
} from "~/lib/notification-catalogue";

// ─── Notifications (server port) ───
// Cadence asks this port to send Notifications; it never talks to the vendor
// itself. Three adapters, chosen like the mail transport:
//   - Knock, when KNOCK_SECRET_API_KEY is set (notifications-knock.server.ts)
//   - no-op, which only logs, for local dev without Knock keys
//   - in-memory fake, which records what was asked, for tests
//
// Services take the port as a parameter (just before `now`) and send through
// `notify`, which never lets a failure reach the domain action.

/** A person a Notification is sent to, or the person who caused it. */
export type NotificationPerson = {
  id: number;
  name: string;
  email: string;
  avatarUrl: string | null;
};

export type NotificationTrigger = {
  kind: NotificationKind;
  recipients: NotificationPerson[];
  /** Who caused it; null for Notifications from Cadence itself. */
  actor: NotificationPerson | null;
  data: NotificationData;
  /** One key per domain event, e.g. `discussion-reply:<commentId>`. */
  idempotencyKey: string;
};

/**
 * A person's stored choices, category × channel. A category or channel that
 * isn't there has no stored choice (see notification-preferences.server.ts
 * for the defaults Cadence writes).
 */
export type NotificationPreferences = Partial<
  Record<NotificationCategory, Partial<Record<NotificationChannel, boolean>>>
>;

export type PreferenceWrite = {
  userId: number;
  preferences: NotificationPreferences;
};

export interface Notifications {
  trigger(notification: NotificationTrigger): Promise<void>;
  /** Creates or updates the person at the vendor: name, email and avatar. */
  syncUser(person: NotificationPerson): Promise<void>;
  /** What the person has stored; `{}` when they have nothing stored yet. */
  getPreferences(userId: number): Promise<NotificationPreferences>;
  /** Replaces everything the person has stored with `preferences`. */
  setPreferences(
    userId: number,
    preferences: NotificationPreferences
  ): Promise<void>;
  /**
   * Archives every Notification a comment caused (those whose data carries
   * this `commentId`), so they leave the Notification Feed.
   */
  archiveForComment(commentId: number): Promise<void>;
}

/**
 * Records every trigger, archive, sync and preference write, and keeps
 * preferences in memory (`preferences` seeds what people have stored).
 * `failWith` makes every call fail, to test resilience.
 */
export function fakeNotifications(
  options: {
    failWith?: Error;
    preferences?: Record<number, NotificationPreferences>;
  } = {}
) {
  const triggers: NotificationTrigger[] = [];
  const archivedCommentIds: number[] = [];
  const syncs: NotificationPerson[] = [];
  const preferenceWrites: PreferenceWrite[] = [];
  const stored = new Map<number, NotificationPreferences>(
    Object.entries(options.preferences ?? {}).map(([id, preferences]) => [
      Number(id),
      preferences,
    ])
  );
  return {
    triggers,
    archivedCommentIds,
    syncs,
    preferenceWrites,
    async trigger(notification: NotificationTrigger) {
      if (options.failWith) throw options.failWith;
      triggers.push(notification);
    },
    async archiveForComment(commentId: number) {
      if (options.failWith) throw options.failWith;
      archivedCommentIds.push(commentId);
    },
    async syncUser(person: NotificationPerson) {
      if (options.failWith) throw options.failWith;
      syncs.push(person);
    },
    async getPreferences(userId: number) {
      if (options.failWith) throw options.failWith;
      return structuredClone(stored.get(userId) ?? {});
    },
    async setPreferences(userId: number, preferences: NotificationPreferences) {
      if (options.failWith) throw options.failWith;
      preferenceWrites.push({ userId, preferences });
      stored.set(userId, structuredClone(preferences));
    },
  } satisfies Notifications & {
    triggers: NotificationTrigger[];
    archivedCommentIds: number[];
    syncs: NotificationPerson[];
    preferenceWrites: PreferenceWrite[];
  };
}

/** Logs instead of sending, for running the app without Knock keys. */
export function noopNotifications(
  log: (message: string) => void = console.log
): Notifications {
  return {
    async trigger(notification) {
      const to = notification.recipients.map((r) => r.id).join(", ");
      log(
        `[notifications] ${notification.kind} → users ${to} (${notification.idempotencyKey}); Knock is not configured, so nothing was sent`
      );
    },
    async archiveForComment(commentId) {
      log(
        `[notifications] archive for comment ${commentId}; Knock is not configured, so nothing was archived`
      );
    },
    async syncUser(person) {
      log(
        `[notifications] sync user ${person.id}; Knock is not configured, so nothing was sent`
      );
    },
    // Nothing is stored without Knock, so everyone has the defaults.
    async getPreferences() {
      return {};
    },
    async setPreferences(userId) {
      log(
        `[notifications] preferences for user ${userId}; Knock is not configured, so nothing was saved`
      );
    },
  };
}

let cached: Notifications | undefined;

/** Knock when KNOCK_SECRET_API_KEY is set, otherwise the no-op adapter. */
export function defaultNotifications(): Notifications {
  if (cached) return cached;
  const env = loadKnockEnv();
  cached = env.secretApiKey
    ? knockNotifications(env.secretApiKey)
    : noopNotifications();
  return cached;
}

/**
 * What the browser needs to open this person's Notification Feed, or null
 * when Knock isn't configured (the feed then shows its empty state). Call it
 * only for the session user: the token it signs reads that user's feed.
 */
export async function getNotificationFeedConnection(
  userId: number
): Promise<NotificationFeedConnection | null> {
  const env = loadKnockEnv();
  if (!env.publicApiKey || !env.signingKey || !env.feedChannelId) return null;
  try {
    return {
      userId: knockUserId(userId),
      userToken: await signKnockUserToken(userId, env.signingKey),
      publicApiKey: env.publicApiKey,
      feedChannelId: env.feedChannelId,
    };
  } catch (error) {
    console.error("[notifications] could not sign the feed token", error);
    return null;
  }
}

/** The fields of a user a Notification needs to name them. */
export function toNotificationPerson(
  user: Pick<typeof users.$inferSelect, "id" | "name" | "email" | "avatarUrl">
): NotificationPerson {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
  };
}

/** Looks a user up as a NotificationPerson; undefined if there's no such user. */
export function findNotificationPerson(
  db: BetterSQLite3Database<typeof schema>,
  userId: number
): NotificationPerson | undefined {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  return user ? toNotificationPerson(user) : undefined;
}

/**
 * Runs a call to the Notifications port best effort: a failure is logged as
 * "`what` failed" and swallowed, so it can never fail the domain action that
 * caused it.
 */
export async function bestEffort(
  what: string,
  work: () => Promise<void>
): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error(`[notifications] ${what} failed`, error);
  }
}

/**
 * Sends a Notification, best effort (see `bestEffort`). Nothing is sent to
 * nobody.
 */
export async function notify(
  notifications: Notifications,
  notification: NotificationTrigger
): Promise<void> {
  if (notification.recipients.length === 0) return;
  await bestEffort(
    `${notification.kind} (${notification.idempotencyKey})`,
    () => notifications.trigger(notification)
  );
}

/**
 * Takes a deleted comment's Notifications out of the feed, best effort (see
 * `bestEffort`).
 */
export async function archiveNotificationsForComment(
  notifications: Notifications,
  commentId: number
): Promise<void> {
  await bestEffort(`archiving for comment ${commentId}`, () =>
    notifications.archiveForComment(commentId)
  );
}
