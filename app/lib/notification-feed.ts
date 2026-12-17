import type { NotificationData } from "~/lib/notification-catalogue";

// ─── Notification Feed (client port) ───
// What the bell and its popover need from the Notification Feed, in Cadence's
// words. The components call only this; the Knock adapter
// (notification-feed-knock.ts) is the only browser code that talks to Knock.
// `emptyNotificationFeed()` stands in when Knock isn't configured.
//
// Later tickets add to this interface: loading more by cursor, marking one
// read, marking all seen and marking all read.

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
  loading: boolean;
};

export interface NotificationFeed {
  getState(): NotificationFeedState;
  /** Calls `listener` whenever the state changes, live updates included. */
  subscribe(listener: () => void): () => void;
  /** Loads the first page and starts listening for live updates. */
  start(): Promise<void>;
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
};

/** The feed when Knock isn't configured: always empty. */
export function emptyNotificationFeed(): NotificationFeed {
  return {
    getState: () => EMPTY_FEED_STATE,
    subscribe: () => () => {},
    start: async () => {},
    dispose: () => {},
  };
}
