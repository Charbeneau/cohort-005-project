import { and, count, eq, isNull } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { coupons, courses, enrollments, purchases, users } from "~/db/schema";
import { enrollStudent } from "~/lib/enrollments.server";
import {
  notify,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";
import { getSeatAvailability } from "~/lib/refunds.server";

// ─── Seats ───
// Claiming a Seat on a Team Licence by its code. A successful claim marks the
// Seat claimed, enrolls the person who claimed it, and then (best effort)
// sends the owning Team Admin a Seat claimed Notification.
//
// Takes the database first, the Notifications port just before `now`, and
// `now` last, so tests can hand in an in-memory database, a fake port and a
// fixed clock.

type Db = BetterSQLite3Database<typeof schema>;

export const SEAT_ON_HOLD =
  "This seat can't be claimed right now. Ask the person who shared it with you.";
export const SEAT_REFUNDED =
  "This seat is no longer available. Ask the person who shared it with you.";

export type ClaimSeatResult =
  | { ok: true; enrollment: typeof enrollments.$inferSelect }
  | { ok: false; error: string };

/**
 * Claims the Seat with this code for `userId`. Refusals come back as
 * `{ ok: false, error }` with a user-facing message.
 */
export async function claimSeat(
  db: Db,
  code: string,
  userId: number,
  userCountry: string,
  notifications: Notifications,
  now: Date
): Promise<ClaimSeatResult> {
  const seat = db.select().from(coupons).where(eq(coupons.code, code)).get();
  if (!seat) {
    return { ok: false, error: "Coupon not found" };
  }

  if (seat.redeemedByUserId !== null) {
    return { ok: false, error: "Coupon has already been redeemed" };
  }

  const availability = getSeatAvailability(db, seat);
  if (availability === "on_hold") {
    return { ok: false, error: SEAT_ON_HOLD };
  }
  if (availability === "refunded") {
    return { ok: false, error: SEAT_REFUNDED };
  }

  const existingEnrollment = db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, userId),
        eq(enrollments.courseId, seat.courseId)
      )
    )
    .get();
  if (existingEnrollment) {
    return { ok: false, error: "You are already enrolled in this course" };
  }

  const purchase = db
    .select()
    .from(purchases)
    .where(eq(purchases.id, seat.purchaseId))
    .get();

  if (purchase?.country && purchase.country !== userCountry) {
    return {
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    };
  }

  db.update(coupons)
    .set({ redeemedByUserId: userId, redeemedAt: now.toISOString() })
    .where(eq(coupons.id, seat.id))
    .run();

  const enrollment = await enrollStudent(
    db,
    userId,
    seat.courseId,
    notifications,
    now
  );

  if (purchase) {
    await notifySeatClaimed(db, seat, purchase.userId, userId, notifications);
  }

  return { ok: true, enrollment };
}

function findPerson(db: Db, id: number): NotificationPerson | undefined {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.id, id))
    .get();
}

/** Unclaimed Seats still available on this Team Licence. */
function countSeatsLeft(db: Db, purchaseId: number): number {
  const row = db
    .select({ seatsLeft: count() })
    .from(coupons)
    .where(
      and(
        eq(coupons.purchaseId, purchaseId),
        isNull(coupons.redeemedAt),
        isNull(coupons.refundedAt)
      )
    )
    .get();
  return row?.seatsLeft ?? 0;
}

/** One Seat claimed Notification per claim, to the Team Admin who bought it. */
async function notifySeatClaimed(
  db: Db,
  seat: typeof coupons.$inferSelect,
  teamAdminId: number,
  claimerId: number,
  notifications: Notifications
): Promise<void> {
  const teamAdmin = findPerson(db, teamAdminId);
  const claimer = findPerson(db, claimerId);
  const course = db
    .select({ title: courses.title })
    .from(courses)
    .where(eq(courses.id, seat.courseId))
    .get();
  if (!teamAdmin || !claimer || !course) return;

  await notify(notifications, {
    kind: "seat-claimed",
    recipients: [teamAdmin],
    actor: claimer,
    data: {
      courseTitle: course.title,
      seatsLeft: countSeatsLeft(db, seat.purchaseId),
      url: "/team",
    },
    idempotencyKey: `seat-claimed:${seat.id}`,
  });
}
