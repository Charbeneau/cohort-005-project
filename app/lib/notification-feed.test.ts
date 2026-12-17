import { describe, expect, it } from "vitest";
import {
  EMPTY_FEED_STATE,
  canLoadMore,
  unreadIdsAmong,
  type FeedNotification,
  type NotificationFeedState,
} from "~/lib/notification-feed";

function notification(
  id: string,
  readAt: string | null = null
): FeedNotification {
  return {
    id,
    kind: "discussion-reply",
    data: {},
    actor: null,
    sentAt: "2026-12-17T10:00:00.000Z",
    readAt,
    seenAt: null,
  };
}

const feed = [
  notification("n1"),
  notification("n2", "2026-12-17T11:00:00.000Z"),
  notification("n3"),
];

describe("marking Notifications read", () => {
  it("marks the unread Notifications asked for", () => {
    expect(unreadIdsAmong(feed, ["n1", "n3"])).toEqual(["n1", "n3"]);
  });

  it("leaves out Notifications that are already read", () => {
    expect(unreadIdsAmong(feed, ["n2", "n3"])).toEqual(["n3"]);
  });

  it("sends nothing when nothing was asked for", () => {
    expect(unreadIdsAmong(feed, [])).toEqual([]);
  });

  it("sends nothing when every Notification asked for is already read", () => {
    expect(unreadIdsAmong(feed, ["n2"])).toEqual([]);
  });

  it("ignores empty ids, unknown ids and repeats", () => {
    expect(unreadIdsAmong(feed, ["", "nope", "n1", "n1"])).toEqual(["n1"]);
  });
});

describe("loading more of the Notification Feed", () => {
  const ready: NotificationFeedState = {
    ...EMPTY_FEED_STATE,
    notifications: feed,
    hasMore: true,
  };

  it("loads the next page when there is one and nothing is loading", () => {
    expect(canLoadMore(ready)).toBe(true);
  });

  it("stops at the oldest Notification", () => {
    expect(canLoadMore({ ...ready, hasMore: false })).toBe(false);
  });

  it("waits while the first page is loading", () => {
    expect(canLoadMore({ ...ready, loading: true })).toBe(false);
  });

  it("never stacks a second request on a page already loading", () => {
    expect(canLoadMore({ ...ready, loadingMore: true })).toBe(false);
  });

  it("has nothing more to load in an empty feed", () => {
    expect(canLoadMore(EMPTY_FEED_STATE)).toBe(false);
  });
});
