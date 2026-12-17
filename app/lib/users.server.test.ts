import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { fakeNotifications } from "./notifications.server";
import { changeNotificationPreference } from "./notification-preferences.server";
import {
  signUp,
  syncAllUsers,
  updateProfile,
  updateUserDetails,
} from "./users.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("signing up", () => {
  it("syncs the new Student", async () => {
    const notifications = fakeNotifications();

    const { user } = await signUp(
      db,
      "Robin Park",
      "robin@example.com",
      notifications
    );

    expect(user).toMatchObject({
      name: "Robin Park",
      email: "robin@example.com",
      role: schema.UserRole.Student,
    });
    expect(notifications.syncs).toEqual([
      {
        id: user.id,
        name: "Robin Park",
        email: "robin@example.com",
        avatarUrl: null,
      },
    ]);
    expect(notifications.preferenceWrites).toHaveLength(1);
  });

  it("logs in an existing email without creating or syncing anyone", async () => {
    const notifications = fakeNotifications();

    const result = await signUp(
      db,
      "Someone Else",
      base.user.email,
      notifications
    );

    expect(result).toMatchObject({
      created: false,
      user: { id: base.user.id },
    });
    expect(notifications.syncs).toEqual([]);
  });

  it("still signs up when the sync fails", async () => {
    const notifications = fakeNotifications({
      failWith: new Error("Knock is down"),
    });

    const { created } = await signUp(
      db,
      "Robin Park",
      "robin@example.com",
      notifications
    );

    expect(created).toBe(true);
  });
});

describe("editing your profile", () => {
  it("syncs a name change", async () => {
    const notifications = fakeNotifications();

    await updateProfile(db, base.user.id, "Tess Ortega", "Hi", notifications);

    expect(notifications.syncs).toEqual([
      {
        id: base.user.id,
        name: "Tess Ortega",
        email: base.user.email,
        avatarUrl: base.user.avatarUrl,
      },
    ]);
  });

  it("doesn't sync when only the bio changes", async () => {
    const notifications = fakeNotifications();

    await updateProfile(
      db,
      base.user.id,
      base.user.name,
      "New bio",
      notifications
    );

    expect(notifications.syncs).toEqual([]);
  });
});

describe("a Platform Admin editing a user", () => {
  it("syncs the new name and email", async () => {
    const notifications = fakeNotifications();

    await updateUserDetails(
      db,
      base.user.id,
      "Tess Ortega",
      "tess@example.com",
      notifications
    );

    expect(notifications.syncs).toEqual([
      expect.objectContaining({
        id: base.user.id,
        name: "Tess Ortega",
        email: "tess@example.com",
      }),
    ]);
  });
});

describe("syncing every user (seed and backfill)", () => {
  it("syncs everyone", async () => {
    const notifications = fakeNotifications();

    await syncAllUsers(db, notifications);

    expect(notifications.syncs.map((person) => person.id).sort()).toEqual(
      [base.user.id, base.instructor.id].sort()
    );
  });

  it("running it twice keeps preferences people already have", async () => {
    const notifications = fakeNotifications();
    await syncAllUsers(db, notifications);
    await changeNotificationPreference(
      notifications,
      base.instructor.id,
      "enrollments",
      "feed",
      true
    );
    const writesBefore = notifications.preferenceWrites.length;

    await syncAllUsers(db, notifications);

    expect(notifications.syncs).toHaveLength(4);
    expect(notifications.preferenceWrites).toHaveLength(writesBefore);
    expect(
      await notifications.getPreferences(base.instructor.id)
    ).toMatchObject({ enrollments: { feed: true } });
  });
});
