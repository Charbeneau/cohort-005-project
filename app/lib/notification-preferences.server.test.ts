import { describe, it, expect, vi } from "vitest";
import {
  fakeNotifications,
  type NotificationPerson,
} from "./notifications.server";
import {
  changeNotificationPreference,
  getNotificationPreferences,
  syncUser,
} from "./notification-preferences.server";

const SAM: NotificationPerson = {
  id: 12,
  name: "Sam Lee",
  email: "sam@example.com",
  avatarUrl: "https://avatars.example/sam.png",
};

describe("syncing a user", () => {
  it("sends their name, email and avatar", async () => {
    const notifications = fakeNotifications();

    await syncUser(notifications, SAM);

    expect(notifications.syncs).toEqual([SAM]);
  });

  it("writes the default preferences for someone with none yet: Enrollments off, everything else on", async () => {
    const notifications = fakeNotifications();

    await syncUser(notifications, SAM);

    expect(notifications.preferenceWrites).toEqual([
      {
        userId: 12,
        preferences: {
          "refund-request-updates": { feed: true },
          "open-refund-requests": { feed: true },
          "seat-claims": { feed: true },
          enrollments: { feed: false },
          "discussion-questions": { feed: true },
          "discussion-replies": { feed: true },
        },
      },
    ]);
  });

  it("leaves preferences that already exist alone", async () => {
    const notifications = fakeNotifications({
      preferences: {
        12: {
          "refund-request-updates": { feed: true },
          "open-refund-requests": { feed: true },
          "seat-claims": { feed: true },
          enrollments: { feed: true },
          "discussion-questions": { feed: false },
          "discussion-replies": { feed: true },
        },
      },
    });

    await syncUser(notifications, SAM);

    expect(notifications.preferenceWrites).toEqual([]);
  });

  it("fills in only the defaults missing from what's stored", async () => {
    const notifications = fakeNotifications({
      preferences: { 12: { "discussion-replies": { feed: false } } },
    });

    await syncUser(notifications, SAM);

    expect(await getNotificationPreferences(notifications, 12)).toMatchObject({
      enrollments: { feed: false },
      "discussion-replies": { feed: false },
      "discussion-questions": { feed: true },
    });
    expect(notifications.preferenceWrites[0]?.preferences).toMatchObject({
      "discussion-replies": { feed: false },
    });
  });

  it("logs a failed sync instead of failing the action", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const notifications = fakeNotifications({
      failWith: new Error("Knock is down"),
    });

    await expect(syncUser(notifications, SAM)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("reading a person's preferences", () => {
  it("shows the defaults for someone with nothing stored", async () => {
    const preferences = await getNotificationPreferences(
      fakeNotifications(),
      12
    );

    expect(preferences.enrollments).toEqual({ feed: false });
    expect(preferences["discussion-replies"]).toEqual({ feed: true });
  });
});

describe("changing one preference", () => {
  it("merges the change and leaves the other preferences alone", async () => {
    const notifications = fakeNotifications({
      preferences: {
        12: {
          enrollments: { feed: true },
          "discussion-questions": { feed: false },
        },
      },
    });

    await changeNotificationPreference(
      notifications,
      12,
      "discussion-replies",
      "feed",
      false
    );

    expect(notifications.preferenceWrites).toEqual([
      {
        userId: 12,
        preferences: {
          enrollments: { feed: true },
          "discussion-questions": { feed: false },
          "discussion-replies": { feed: false },
        },
      },
    ]);
  });

  it("lets an Instructor opt in to Enrollments", async () => {
    const notifications = fakeNotifications();
    await syncUser(notifications, SAM);

    await changeNotificationPreference(
      notifications,
      12,
      "enrollments",
      "feed",
      true
    );

    const preferences = await getNotificationPreferences(notifications, 12);
    expect(preferences.enrollments).toEqual({ feed: true });
    expect(preferences["seat-claims"]).toEqual({ feed: true });
  });

  it("fails loudly when the change can't be saved, so the switch can flip back", async () => {
    const notifications = fakeNotifications({
      failWith: new Error("Knock is down"),
    });

    await expect(
      changeNotificationPreference(
        notifications,
        12,
        "enrollments",
        "feed",
        true
      )
    ).rejects.toThrow("Knock is down");
  });
});
