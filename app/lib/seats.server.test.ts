import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { RefundStatus, UserRole } from "~/db/schema";
import { fakeNotifications } from "~/lib/notifications.server";
import { claimSeat } from "./seats.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let teamAdmin: typeof schema.users.$inferSelect;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  teamAdmin = addPerson("Tess");
});

function addPerson(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: UserRole.Student,
    })
    .returning()
    .get();
}

function buyTeamLicence(seats: number, country: string | null = null) {
  const team = db.insert(schema.teams).values({}).returning().get();
  const purchase = db
    .insert(schema.purchases)
    .values({
      userId: teamAdmin.id,
      courseId: base.course.id,
      amountPaid: 7900 * seats,
      country,
    })
    .returning()
    .get();
  const codes = Array.from(
    { length: seats },
    (_, i) =>
      db
        .insert(schema.coupons)
        .values({
          teamId: team.id,
          courseId: base.course.id,
          code: `SEAT-${purchase.id}-${i}`,
          purchaseId: purchase.id,
        })
        .returning()
        .get().code
  );
  return { purchase, codes };
}

describe("claiming a Seat", () => {
  it("enrolls the person and marks the Seat claimed by them", async () => {
    const { codes } = buyTeamLicence(2);

    const result = await claimSeat(
      db,
      codes[0],
      base.user.id,
      "",
      fakeNotifications(),
      NOW
    );

    expect(result).toMatchObject({
      ok: true,
      enrollment: {
        userId: base.user.id,
        courseId: base.course.id,
        enrolledAt: NOW.toISOString(),
      },
    });
    const seat = db
      .select()
      .from(schema.coupons)
      .where(eq(schema.coupons.code, codes[0]))
      .get();
    expect(seat).toMatchObject({
      redeemedByUserId: base.user.id,
      redeemedAt: NOW.toISOString(),
    });
  });

  it("enrolls a Lapsed Student again", async () => {
    const { codes } = buyTeamLicence(2);
    const first = await claimSeat(
      db,
      codes[0],
      base.user.id,
      "",
      fakeNotifications(),
      NOW
    );
    if (!first.ok) throw new Error("first claim should succeed");
    // A refund takes the Enrollment away: Lapsed.
    db.delete(schema.enrollments)
      .where(eq(schema.enrollments.id, first.enrollment.id))
      .run();

    const again = await claimSeat(
      db,
      codes[1],
      base.user.id,
      "",
      fakeNotifications(),
      NOW
    );

    expect(again.ok).toBe(true);
  });

  it("allows a claim from the buyer's country", async () => {
    const { codes } = buyTeamLicence(1, "IN");

    expect(
      (
        await claimSeat(
          db,
          codes[0],
          base.user.id,
          "IN",
          fakeNotifications(),
          NOW
        )
      ).ok
    ).toBe(true);
  });
});

describe("refusing to claim a Seat", () => {
  it("refuses a code that doesn't exist", async () => {
    expect(
      await claimSeat(db, "NOPE", base.user.id, "", fakeNotifications(), NOW)
    ).toEqual({
      ok: false,
      error: "Coupon not found",
    });
  });

  it("refuses a Seat someone has already claimed", async () => {
    const { codes } = buyTeamLicence(1);
    const other = addPerson("Olly");
    await claimSeat(db, codes[0], other.id, "", fakeNotifications(), NOW);

    expect(
      await claimSeat(db, codes[0], base.user.id, "", fakeNotifications(), NOW)
    ).toEqual({
      ok: false,
      error: "Coupon has already been redeemed",
    });
  });

  it("refuses a Seat on hold while its Team Licence has an Open Refund Request", async () => {
    const { purchase, codes } = buyTeamLicence(1);
    db.insert(schema.refunds)
      .values({
        purchaseId: purchase.id,
        status: RefundStatus.Open,
        reason: "Wrong course.",
      })
      .run();

    expect(
      await claimSeat(db, codes[0], base.user.id, "", fakeNotifications(), NOW)
    ).toEqual({
      ok: false,
      error:
        "This seat can't be claimed right now. Ask the person who shared it with you.",
    });
  });

  it("refuses a refunded Seat", async () => {
    const { codes } = buyTeamLicence(1);
    db.update(schema.coupons)
      .set({ refundedAt: NOW.toISOString() })
      .where(eq(schema.coupons.code, codes[0]))
      .run();

    expect(
      await claimSeat(db, codes[0], base.user.id, "", fakeNotifications(), NOW)
    ).toEqual({
      ok: false,
      error:
        "This seat is no longer available. Ask the person who shared it with you.",
    });
  });

  it("refuses someone already enrolled on the course, leaving the Seat unclaimed", async () => {
    const { codes } = buyTeamLicence(2);
    await claimSeat(db, codes[0], base.user.id, "", fakeNotifications(), NOW);

    expect(
      await claimSeat(db, codes[1], base.user.id, "", fakeNotifications(), NOW)
    ).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    const other = addPerson("Olly");
    expect(
      (await claimSeat(db, codes[1], other.id, "", fakeNotifications(), NOW)).ok
    ).toBe(true);
  });

  it("refuses a claim from a different country from the buyer's", async () => {
    const { codes } = buyTeamLicence(1, "IN");

    expect(
      await claimSeat(
        db,
        codes[0],
        base.user.id,
        "US",
        fakeNotifications(),
        NOW
      )
    ).toEqual({
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
  });
});

describe("notifying the Team Admin of a claimed Seat", () => {
  it("claiming a Seat notifies the Team Admin who owns the Team Licence, with the Seats left", async () => {
    const { codes } = buyTeamLicence(3);
    const notifications = fakeNotifications();

    await claimSeat(db, codes[0], base.user.id, "", notifications, NOW);

    // The claim is also an Enrollment, which notifies the Instructor.
    expect(
      notifications.triggers.filter((t) => t.kind === "seat-claimed")
    ).toEqual([
      {
        kind: "seat-claimed",
        recipients: [
          {
            id: teamAdmin.id,
            name: "Tess",
            email: "tess@example.com",
            avatarUrl: null,
          },
        ],
        actor: {
          id: base.user.id,
          name: base.user.name,
          email: base.user.email,
          avatarUrl: base.user.avatarUrl,
        },
        data: {
          courseTitle: base.course.title,
          seatsLeft: 2,
          url: "/team",
        },
        idempotencyKey: expect.stringMatching(/^seat-claimed:\d+$/),
      },
    ]);
  });

  it("a refused claim notifies nobody", async () => {
    const { codes } = buyTeamLicence(1, "IN");
    const notifications = fakeNotifications();

    await claimSeat(db, codes[0], base.user.id, "US", notifications, NOW);

    expect(notifications.triggers).toEqual([]);
  });

  it("counts only the Seats still unclaimed and unrefunded as left", async () => {
    const { codes } = buyTeamLicence(4);
    await claimSeat(
      db,
      codes[0],
      addPerson("Olly").id,
      "",
      fakeNotifications(),
      NOW
    );
    db.update(schema.coupons)
      .set({ refundedAt: NOW.toISOString() })
      .where(eq(schema.coupons.code, codes[1]))
      .run();
    const notifications = fakeNotifications();

    await claimSeat(db, codes[2], base.user.id, "", notifications, NOW);

    expect(
      notifications.triggers.find((t) => t.kind === "seat-claimed")?.data
        .seatsLeft
    ).toBe(1);
  });

  it("still claims the Seat when sending the Notification fails", async () => {
    const { codes } = buyTeamLicence(1);
    const notifications = fakeNotifications({
      failWith: new Error("Knock is down"),
    });

    const result = await claimSeat(
      db,
      codes[0],
      base.user.id,
      "",
      notifications,
      NOW
    );

    expect(result.ok).toBe(true);
  });
});

describe("claiming a Seat notifies the Instructor", () => {
  it("tells the course's Instructor about the new Enrollment", async () => {
    const notifications = fakeNotifications();
    const { codes } = buyTeamLicence(1);

    await claimSeat(db, codes[0], base.user.id, "", notifications, NOW);

    expect(
      notifications.triggers.find((t) => t.kind === "new-enrollment")
    ).toMatchObject({
      recipients: [{ id: base.instructor.id }],
      actor: { id: base.user.id },
      data: { courseTitle: "Test Course" },
    });
  });
});
