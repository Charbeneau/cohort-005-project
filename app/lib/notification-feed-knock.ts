import Knock, {
  NetworkStatus,
  type Feed,
  type FeedItem,
  type FeedStoreState,
  type Recipient,
} from "@knocklabs/client";
import type { NotificationData } from "~/lib/notification-catalogue";
import {
  canLoadMore,
  unreadIdsAmong,
  type FeedNotification,
  type NotificationActor,
  type NotificationFeed,
  type NotificationFeedConnection,
  type NotificationFeedState,
} from "~/lib/notification-feed";

// ─── Notification Feed through Knock (browser) ───
// The only browser module that talks to Knock. It opens one real-time socket
// for the signed-in person; nothing polls (Knock rate-limits quick reads).
// Create it only in the browser (an effect), never during server rendering.
//
// Knock calls `getUserToken` shortly before the signed token expires, so a
// fresher token from a later page load can be handed over without
// reconnecting.

const PAGE_SIZE = 50;

function toData(data: FeedItem["data"]): NotificationData {
  const flat: NotificationData = {};
  for (const [key, value] of Object.entries(data ?? {})) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      flat[key] = value;
    }
  }
  return flat;
}

function toActor(recipient: Recipient | undefined): NotificationActor | null {
  if (!recipient || "collection" in recipient) return null;
  if (!recipient.name) return null;
  return { name: recipient.name, avatarUrl: recipient.avatar ?? null };
}

function toNotification(item: FeedItem): FeedNotification {
  return {
    id: item.id,
    kind: item.source.key,
    data: toData(item.data),
    actor: toActor(item.actors[0]),
    sentAt: item.inserted_at,
    readAt: item.read_at,
    seenAt: item.seen_at,
  };
}

function toState(state: FeedStoreState): NotificationFeedState {
  return {
    notifications: state.items.map(toNotification),
    unseenCount: state.metadata.unseen_count,
    unreadCount: state.metadata.unread_count,
    loading: state.loading,
    loadingMore: state.networkStatus === NetworkStatus.fetchMore,
    hasMore: state.pageInfo.after !== null,
  };
}

export function knockNotificationFeed(
  connection: NotificationFeedConnection,
  getUserToken: () => string
): NotificationFeed {
  const knock = new Knock(connection.publicApiKey);
  knock.authenticate({ id: connection.userId }, connection.userToken, {
    // Cadence's server owns the Knock user; the browser never writes it.
    identificationStrategy: "skip",
    onUserTokenExpiring: async () => getUserToken(),
  });
  const feed: Feed = knock.feeds.initialize(connection.feedChannelId, {
    page_size: PAGE_SIZE,
  });

  // Map Knock's state only when it changes, so React sees a stable snapshot.
  let source = feed.getState();
  let snapshot = toState(source);
  function getState() {
    const current = feed.getState();
    if (current !== source) {
      source = current;
      snapshot = toState(current);
    }
    return snapshot;
  }

  return {
    getState,
    subscribe(listener) {
      return feed.store.subscribe(() => listener());
    },
    async start() {
      feed.listenForUpdates();
      await feed.fetch();
    },
    async loadMore() {
      if (!canLoadMore(getState())) return;
      // Knock reads the `after` cursor itself and appends the older page.
      await feed.fetchNextPage();
    },
    async markRead(ids) {
      const toMark = unreadIdsAmong(getState().notifications, ids);
      if (toMark.length === 0) return;
      const items = feed
        .getState()
        .items.filter((item) => toMark.includes(item.id));
      await feed.markAsRead(items);
    },
    async markAllSeen() {
      // A bulk update on the channel: covers Notifications not yet loaded.
      await feed.markAllAsSeen();
    },
    async markAllRead() {
      await feed.markAllAsRead();
    },
    dispose() {
      feed.dispose();
      knock.teardown();
    },
  };
}
