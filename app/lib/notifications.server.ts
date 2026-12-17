import type {
  NotificationData,
  NotificationKind,
} from "~/lib/notification-catalogue";
import { knockNotifications } from "~/lib/notifications-knock.server";
import { loadKnockEnv } from "~/lib/knock-env.server";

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

export interface Notifications {
  trigger(notification: NotificationTrigger): Promise<void>;
}

/** Records every trigger; optionally fails every call to test resilience. */
export function fakeNotifications(options: { failWith?: Error } = {}) {
  const triggers: NotificationTrigger[] = [];
  return {
    triggers,
    async trigger(notification: NotificationTrigger) {
      if (options.failWith) throw options.failWith;
      triggers.push(notification);
    },
  } satisfies Notifications & { triggers: NotificationTrigger[] };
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
 * Sends a Notification, best effort: a failure is logged and swallowed so it
 * can never fail the domain action that caused it. Nothing is sent to nobody.
 */
export async function notify(
  notifications: Notifications,
  notification: NotificationTrigger
): Promise<void> {
  if (notification.recipients.length === 0) return;
  try {
    await notifications.trigger(notification);
  } catch (error) {
    console.error(
      `[notifications] ${notification.kind} (${notification.idempotencyKey}) failed`,
      error
    );
  }
}
