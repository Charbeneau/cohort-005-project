import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from "~/lib/notification-catalogue";

// ─── Notification switches ───
// Which preference categories a person gets a switch for on /settings. A
// switch is shown by what the person is or has (a Purchase, a Team Licence,
// a course they teach), not by their role alone. A hidden switch keeps its
// default, so it can appear later without anything being written.

type Db = BetterSQLite3Database<typeof schema>;

export function visibleNotificationCategories(
  db: Db,
  userId: number
): NotificationCategory[] {
  const user = db
    .select({ role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .get();
  // Discussion Questions and Enrollments go to a course's Instructor, so
  // teaching a course counts as well as the Instructor role.
  const teachesACourse = !!db
    .select({ id: schema.courses.id })
    .from(schema.courses)
    .where(eq(schema.courses.instructorId, userId))
    .get();
  const isInstructor =
    user?.role === schema.UserRole.Instructor || teachesACourse;
  const isPlatformAdmin = user?.role === schema.UserRole.Admin;

  const hasPurchase = !!db
    .select({ id: schema.purchases.id })
    .from(schema.purchases)
    .where(eq(schema.purchases.userId, userId))
    .get();

  // A Team Licence is a Purchase with Seats; its buyer is the Team Admin who
  // is told when a Seat is claimed.
  const isTeamAdmin = !!db
    .select({ id: schema.coupons.id })
    .from(schema.coupons)
    .innerJoin(
      schema.purchases,
      eq(schema.coupons.purchaseId, schema.purchases.id)
    )
    .where(eq(schema.purchases.userId, userId))
    .get();

  const shown: Record<NotificationCategory, boolean> = {
    "refund-request-updates": hasPurchase,
    "open-refund-requests": isPlatformAdmin,
    "seat-claims": isTeamAdmin,
    enrollments: isInstructor,
    "discussion-questions": isInstructor,
    "discussion-replies": true,
  };
  return NOTIFICATION_CATEGORIES.filter((category) => shown[category]);
}
