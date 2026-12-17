import type { NotificationData } from "~/lib/notification-catalogue";

// ─── Notification Feed (client port) ───
// What the bell and its popover need from the Notification Feed, in Cadence's
// words. The components call only this; the Knock adapter
// (notification-feed-knock.ts) is the only browser code that talks to Knock.
// `emptyNotificationFeed()` stands in when Knock isn't configured.

/** Who caused a Notification. Absent for Notifications from Cadence itself. */
export type NotificationActor = {
  name: string;
  avatarUrl: string | null;
};

/** One Notification as it sits in the feed. */
export type FeedNotification = {
  id: string;
  /** The catalogue kind; a string because it comes back from the vendor. */
  kind: string;
  data: NotificationData;
  actor: NotificationActor | null;
  sentAt: string;
  readAt: string | null;
  seenAt: string | null;
};

export type NotificationFeedState = {
  /** Newest first. */
  notifications: FeedNotification[];
  unseenCount: number;
  unreadCount: number;
  /** The first page is loading. */
  loading: boolean;
  /** An older page is loading. */
  loadingMore: boolean;
  /** Older Notifications exist that haven't loaded yet. */
  hasMore: boolean;
};

export interface NotificationFeed {
  getState(): NotificationFeedState;
  /** Calls `listener` whenever the state changes, live updates included. */
  subscribe(listener: () => void): () => void;
  /** Loads the first page and starts listening for live updates. */
  start(): Promise<void>;
  /** Loads the next older page, if there is one and none is loading. */
  loadMore(): Promise<void>;
  /** Marks these Notifications read. Already-read ones are skipped. */
  markRead(ids: string[]): Promise<void>;
  /** Marks every Notification in the feed seen, loaded or not. */
  markAllSeen(): Promise<void>;
  /** Marks every Notification in the feed read, loaded or not. */
  markAllRead(): Promise<void>;
  /** Stops listening and lets go of the connection. */
  dispose(): void;
}

/**
 * What the browser needs to open one person's Notification Feed. The server
 * signs `userToken` for the session user only, so it can't read anyone
 * else's feed.
 */
export type NotificationFeedConnection = {
  userId: string;
  userToken: string;
  publicApiKey: string;
  feedChannelId: string;
};

export const EMPTY_FEED_STATE: NotificationFeedState = {
  notifications: [],
  unseenCount: 0,
  unreadCount: 0,
  loading: false,
  loadingMore: false,
  hasMore: false,
};

/**
 * The ids a "mark read" call should send: those asked for that are loaded and
 * still unread, each once. Knock rejects a call with no ids (422), so callers
 * send nothing when this is empty.
 */
export function unreadIdsAmong(
  notifications: FeedNotification[],
  ids: string[]
): string[] {
  const unread = new Set(
    notifications.filter((n) => n.readAt === null).map((n) => n.id)
  );
  return [...new Set(ids)].filter((id) => unread.has(id));
}

/**
 * Whether to ask for the next older page now. Never while a page is already
 * loading, so scrolling can't stack requests into Knock's rate limit.
 */
export function canLoadMore(state: NotificationFeedState): boolean {
  return state.hasMore && !state.loading && !state.loadingMore;
}

/** The feed when Knock isn't configured: always empty. */
export function emptyNotificationFeed(): NotificationFeed {
  return {
    getState: () => EMPTY_FEED_STATE,
    subscribe: () => () => {},
    start: async () => {},
    loadMore: async () => {},
    markRead: async () => {},
    markAllSeen: async () => {},
    markAllRead: async () => {},
    dispose: () => {},
  };
}
