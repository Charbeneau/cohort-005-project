import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { visibleNotificationCategories } from "./notification-switches.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function buyForSelf(userId: number) {
  db.insert(schema.purchases)
    .values({ userId, courseId: base.course.id, amountPaid: 7900 })
    .run();
}

function buySeats(userId: number, seats: number) {
  const team = db.insert(schema.teams).values({}).returning().get();
  db.insert(schema.teamMembers)
    .values({ teamId: team.id, userId, role: schema.TeamMemberRole.Admin })
    .run();
  const purchase = db
    .insert(schema.purchases)
    .values({ userId, courseId: base.course.id, amountPaid: 7900 * seats })
    .returning()
    .get();
  for (let i = 0; i < seats; i++) {
    db.insert(schema.coupons)
      .values({
        teamId: team.id,
        courseId: base.course.id,
        code: `SEAT-${purchase.id}-${i}`,
        purchaseId: purchase.id,
      })
      .run();
  }
}

function addPlatformAdmin() {
  return db
    .insert(schema.users)
    .values({
      name: "Alex Rivera",
      email: "alex@example.com",
      role: schema.UserRole.Admin,
    })
    .returning()
    .get();
}

describe("which Notification switches a person sees", () => {
  it("a Student with no Purchase sees only Discussion Replies", () => {
    expect(visibleNotificationCategories(db, base.user.id)).toEqual([
      "discussion-replies",
    ]);
  });

  it("a Student with a Purchase also sees Refund Request updates", () => {
    buyForSelf(base.user.id);

    expect(visibleNotificationCategories(db, base.user.id)).toEqual([
      "refund-request-updates",
      "discussion-replies",
    ]);
  });

  it("a Team Admin who bought a Team Licence sees Seat claims and Refund Request updates", () => {
    buySeats(base.user.id, 3);

    expect(visibleNotificationCategories(db, base.user.id)).toEqual([
      "refund-request-updates",
      "seat-claims",
      "discussion-replies",
    ]);
  });

  it("an Instructor sees Enrollments and Discussion Questions", () => {
    expect(visibleNotificationCategories(db, base.instructor.id)).toEqual([
      "enrollments",
      "discussion-questions",
      "discussion-replies",
    ]);
  });

  it("a Platform Admin sees Open Refund Requests", () => {
    const platformAdmin = addPlatformAdmin();

    expect(visibleNotificationCategories(db, platformAdmin.id)).toEqual([
      "open-refund-requests",
      "discussion-replies",
    ]);
  });

  it("a Platform Admin who teaches a course and bought a Team Licence sees every switch", () => {
    const platformAdmin = addPlatformAdmin();
    db.update(schema.courses)
      .set({ instructorId: platformAdmin.id })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    buySeats(platformAdmin.id, 2);

    expect(visibleNotificationCategories(db, platformAdmin.id)).toEqual([
      "refund-request-updates",
      "open-refund-requests",
      "seat-claims",
      "enrollments",
      "discussion-questions",
      "discussion-replies",
    ]);
  });

  it("a Student who claimed a Seat sees only Discussion Replies", () => {
    const seatHolder = db
      .insert(schema.users)
      .values({
        name: "Sam Lee",
        email: "sam@example.com",
        role: schema.UserRole.Student,
      })
      .returning()
      .get();
    buySeats(base.user.id, 1);
    db.update(schema.coupons)
      .set({ redeemedByUserId: seatHolder.id, redeemedAt: new Date().toISOString() })
      .run();

    expect(visibleNotificationCategories(db, seatHolder.id)).toEqual([
      "discussion-replies",
    ]);
  });
});
