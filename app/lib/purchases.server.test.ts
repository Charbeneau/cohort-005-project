import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { buyCourse } from "./purchases.server";
import { fakeNotifications } from "./notifications.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let notifications: ReturnType<typeof fakeNotifications>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  notifications = fakeNotifications();
});

describe("buying a course", () => {
  it("an Individual Purchase enrolls the buyer and tells the Instructor", async () => {
    const result = await buyCourse(
      db,
      base.user.id,
      base.course.id,
      { kind: "individual_purchase", amountPaid: 7900, country: "US" },
      notifications,
      NOW
    );

    expect(result.enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
    });
    expect(notifications.triggers.map((t) => t.kind)).toEqual([
      "new-enrollment",
    ]);
  });

  it("a Team Licence creates the Seats but enrolls nobody and sends no new-enrollment", async () => {
    const result = await buyCourse(
      db,
      base.user.id,
      base.course.id,
      { kind: "team_licence", amountPaid: 7900 * 3, country: "US", seats: 3 },
      notifications,
      NOW
    );

    expect(result.enrollment).toBeNull();
    expect(result.seats).toHaveLength(3);
    expect(notifications.triggers).toEqual([]);
  });
});
