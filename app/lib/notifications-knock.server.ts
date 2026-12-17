import Knock, { NotFoundError, signUserToken } from "@knocklabs/node";
import type { PreferenceSet } from "@knocklabs/node/resources/recipients/preferences";
import { NOTIFICATION_CATEGORIES } from "~/lib/notification-catalogue";
import type {
  NotificationPerson,
  NotificationPreferences,
  Notifications,
} from "~/lib/notifications.server";

// ─── Notifications through Knock ───
// The only server module that talks to Knock. Each catalogue kind is a Knock
// workflow with the same key, and a Cadence user id is the Knock user id as a
// string. The workflows must be committed in Knock before they can be
// triggered (an uncommitted workflow answers 404).
//
// Sending is inline after a domain write, so a slow or down Knock must not
// hold the request: a short timeout and no retries (v1 has none by design).

const REQUEST_TIMEOUT_MS = 3_000;

export function knockUserId(userId: number): string {
  return String(userId);
}

// Inline identify: Knock upserts the user with these properties, so the
// actor's name and avatar are current even before a dedicated user sync.
function toKnockUser(person: NotificationPerson) {
  return {
    id: knockUserId(person.id),
    name: person.name,
    email: person.email,
    avatar: person.avatarUrl,
  };
}

// The layout signs a fresh token on every page load; the browser swaps it in
// shortly before the old one expires. Twelve hours covers a long idle tab.
const USER_TOKEN_LIFETIME_SECONDS = 12 * 60 * 60;

/**
 * Signs an RS256 user token for one person (enhanced security), so the
 * browser can read that person's Notification Feed and no one else's.
 */
export async function signKnockUserToken(
  userId: number,
  signingKey: string
): Promise<string> {
  return signUserToken(knockUserId(userId), {
    signingKey,
    expiresInSeconds: USER_TOKEN_LIFETIME_SECONDS,
  });
}

// Preferences: each Cadence category is a Knock workflow category with the
// same key (set on each workflow in the dashboard, then committed), and the
// `feed` channel is Knock's `in_app_feed` channel type. Everything lives in
// the person's "default" preference set.
const PREFERENCE_SET = "default";

type KnockCategories = NonNullable<PreferenceSet["categories"]>;

function feedSettingOf(value: KnockCategories[string] | undefined) {
  if (typeof value === "boolean") return value;
  const feed = value?.channel_types?.in_app_feed;
  return typeof feed === "boolean" ? feed : undefined;
}

function fromKnockPreferences(
  categories: KnockCategories | null | undefined
): NotificationPreferences {
  const preferences: NotificationPreferences = {};
  for (const category of NOTIFICATION_CATEGORIES) {
    const feed = feedSettingOf(categories?.[category]);
    if (feed !== undefined) preferences[category] = { feed };
  }
  return preferences;
}

// Kept in the per-channel object form so an email channel can slot in later.
function toKnockCategories(preferences: NotificationPreferences) {
  const categories: Record<
    string,
    { channel_types: { in_app_feed: boolean } }
  > = {};
  for (const category of NOTIFICATION_CATEGORIES) {
    const feed = preferences[category]?.feed;
    if (feed !== undefined) {
      categories[category] = { channel_types: { in_app_feed: feed } };
    }
  }
  return categories;
}

export function knockNotifications(secretApiKey: string): Notifications {
  const knock = new Knock({
    apiKey: secretApiKey,
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });

  return {
    async trigger(notification) {
      await knock.workflows.trigger(
        notification.kind,
        {
          recipients: notification.recipients.map(toKnockUser),
          actor: notification.actor ? toKnockUser(notification.actor) : null,
          data: notification.data,
        },
        // Sent as the Idempotency-Key header; without it the SDK would make
        // up a random key per call.
        { idempotencyKey: notification.idempotencyKey }
      );
    },

    // users.update is Knock's identify (an upsert). Role is never sent.
    async syncUser(person) {
      const { id, ...properties } = toKnockUser(person);
      await knock.users.update(id, properties);
    },

    async getPreferences(userId) {
      try {
        const set = await knock.users.getPreferences(
          knockUserId(userId),
          PREFERENCE_SET
        );
        return fromKnockPreferences(set.categories);
      } catch (error) {
        if (error instanceof NotFoundError) return {};
        throw error;
      }
    },

    // Knock replaces the whole set; callers merge before writing.
    async setPreferences(userId, preferences) {
      await knock.users.setPreferences(knockUserId(userId), PREFERENCE_SET, {
        categories: toKnockCategories(preferences),
      });
    },

    // Every Discussion trigger carries its own comment's id as a number in
    // `data.commentId`, so Knock's trigger_data filter finds exactly the
    // Notifications that comment caused (checked against Knock Development:
    // the filter works with the secret key and matches on JSON type, so the
    // id must stay a number). The feed leaves archived messages out.
    async archiveForComment(commentId) {
      const messageIds: string[] = [];
      for await (const message of knock.messages.list({
        trigger_data: JSON.stringify({ commentId }),
      })) {
        if (!message.archived_at) messageIds.push(message.id);
      }
      // Knock answers an empty batch with 422.
      if (messageIds.length === 0) return;
      await knock.messages.batch.archive({ message_ids: messageIds });
    },
  };
}
