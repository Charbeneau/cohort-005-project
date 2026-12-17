import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  EMPTY_FEED_STATE,
  emptyNotificationFeed,
  type NotificationFeed,
  type NotificationFeedConnection,
  type NotificationFeedState,
} from "~/lib/notification-feed";

/**
 * The signed-in person's Notification Feed, live.
 *
 * One connection per person: it's opened when the person (or the feed
 * configuration) changes, e.g. on a DevUI switch, and not when the layout
 * merely hands over a freshly signed token after a navigation. The newest
 * token is kept for Knock to pick up before the current one expires.
 */
export function useNotificationFeed(
  connection: NotificationFeedConnection | null
): { feed: NotificationFeed; state: NotificationFeedState } {
  const [feed, setFeed] = useState<NotificationFeed>(emptyNotificationFeed);

  const latestToken = useRef(connection?.userToken ?? "");
  latestToken.current = connection?.userToken ?? "";

  // A token alone changing must not reconnect, so the effect depends on
  // everything but the token, and reads the token through a ref.
  const userId = connection?.userId;
  const publicApiKey = connection?.publicApiKey;
  const feedChannelId = connection?.feedChannelId;

  useEffect(() => {
    // Never show the previous person's Notifications while the next connect.
    setFeed(emptyNotificationFeed());
    if (!userId || !publicApiKey || !feedChannelId) return;

    let disposed = false;
    let opened: NotificationFeed | null = null;

    // Loaded here, not at the top, so the vendor client never runs on the
    // server and stays out of the main bundle.
    import("~/lib/notification-feed-knock").then(
      ({ knockNotificationFeed }) => {
        if (disposed) return;
        opened = knockNotificationFeed(
          {
            userId,
            userToken: latestToken.current,
            publicApiKey,
            feedChannelId,
          },
          () => latestToken.current
        );
        setFeed(opened);
        opened.start().catch((error: unknown) => {
          console.error("[notifications] could not load the feed", error);
        });
      }
    );

    return () => {
      disposed = true;
      opened?.dispose();
    };
  }, [userId, publicApiKey, feedChannelId]);

  const state = useSyncExternalStore(
    feed.subscribe,
    feed.getState,
    () => EMPTY_FEED_STATE
  );

  return { feed, state };
}
