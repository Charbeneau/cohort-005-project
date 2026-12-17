import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { RefundStatus, UserRole } from "~/db/schema";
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
  it("enrolls the person and marks the Seat claimed by them", () => {
    const { codes } = buyTeamLicence(2);

    const result = claimSeat(db, codes[0], base.user.id, "", NOW);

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

  it("enrolls a Lapsed Student again", () => {
    const { codes } = buyTeamLicence(2);
    const first = claimSeat(db, codes[0], base.user.id, "", NOW);
    if (!first.ok) throw new Error("first claim should succeed");
    // A refund takes the Enrollment away: Lapsed.
    db.delete(schema.enrollments)
      .where(eq(schema.enrollments.id, first.enrollment.id))
      .run();

    const again = claimSeat(db, codes[1], base.user.id, "", NOW);

    expect(again.ok).toBe(true);
  });

  it("allows a claim from the buyer's country", () => {
    const { codes } = buyTeamLicence(1, "IN");

    expect(claimSeat(db, codes[0], base.user.id, "IN", NOW).ok).toBe(true);
  });
});

describe("refusing to claim a Seat", () => {
  it("refuses a code that doesn't exist", () => {
    expect(claimSeat(db, "NOPE", base.user.id, "", NOW)).toEqual({
      ok: false,
      error: "Coupon not found",
    });
  });

  it("refuses a Seat someone has already claimed", () => {
    const { codes } = buyTeamLicence(1);
    const other = addPerson("Olly");
    claimSeat(db, codes[0], other.id, "", NOW);

    expect(claimSeat(db, codes[0], base.user.id, "", NOW)).toEqual({
      ok: false,
      error: "Coupon has already been redeemed",
    });
  });

  it("refuses a Seat on hold while its Team Licence has an Open Refund Request", () => {
    const { purchase, codes } = buyTeamLicence(1);
    db.insert(schema.refunds)
      .values({
        purchaseId: purchase.id,
        status: RefundStatus.Open,
        reason: "Wrong course.",
      })
      .run();

    expect(claimSeat(db, codes[0], base.user.id, "", NOW)).toEqual({
      ok: false,
      error:
        "This seat can't be claimed right now. Ask the person who shared it with you.",
    });
  });

  it("refuses a refunded Seat", () => {
    const { codes } = buyTeamLicence(1);
    db.update(schema.coupons)
      .set({ refundedAt: NOW.toISOString() })
      .where(eq(schema.coupons.code, codes[0]))
      .run();

    expect(claimSeat(db, codes[0], base.user.id, "", NOW)).toEqual({
      ok: false,
      error:
        "This seat is no longer available. Ask the person who shared it with you.",
    });
  });

  it("refuses someone already enrolled on the course, leaving the Seat unclaimed", () => {
    const { codes } = buyTeamLicence(2);
    claimSeat(db, codes[0], base.user.id, "", NOW);

    expect(claimSeat(db, codes[1], base.user.id, "", NOW)).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    const other = addPerson("Olly");
    expect(claimSeat(db, codes[1], other.id, "", NOW).ok).toBe(true);
  });

  it("refuses a claim from a different country from the buyer's", () => {
    const { codes } = buyTeamLicence(1, "IN");

    expect(claimSeat(db, codes[0], base.user.id, "US", NOW)).toEqual({
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
  });
});
