import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import {
  coupons,
  purchases,
  teamMembers,
  teams,
  TeamMemberRole,
} from "~/db/schema";
import { enrollStudent } from "~/lib/enrollments.server";
import type { Notifications } from "~/lib/notifications.server";

// ─── Buying a course ───
// An Individual Purchase enrolls the buyer (and so tells the Instructor, see
// enrollments.server.ts). A Team Licence only creates Seats for the buyer's
// team: nobody is enrolled until a Seat is claimed, so it sends nothing.

type Db = BetterSQLite3Database<typeof schema>;

export type PurchaseChoice =
  | { kind: "individual_purchase"; amountPaid: number; country: string | null }
  | {
      kind: "team_licence";
      amountPaid: number;
      country: string | null;
      seats: number;
    };

function getTeamForAdmin(db: Db, userId: number) {
  const membership = db
    .select()
    .from(teamMembers)
    .where(
      and(
        eq(teamMembers.userId, userId),
        eq(teamMembers.role, TeamMemberRole.Admin)
      )
    )
    .get();
  if (!membership) return undefined;
  return db.select().from(teams).where(eq(teams.id, membership.teamId)).get();
}

function getOrCreateTeamForUser(db: Db, userId: number) {
  const existingTeam = getTeamForAdmin(db, userId);
  if (existingTeam) return existingTeam;

  const team = db.insert(teams).values({}).returning().get();
  db.insert(teamMembers)
    .values({ teamId: team.id, userId, role: TeamMemberRole.Admin })
    .run();
  return team;
}

function createSeats(
  db: Db,
  teamId: number,
  courseId: number,
  purchaseId: number,
  quantity: number
) {
  return Array.from({ length: quantity }, () =>
    db
      .insert(coupons)
      .values({
        teamId,
        courseId,
        code: crypto.randomBytes(12).toString("base64url"),
        purchaseId,
      })
      .returning()
      .get()
  );
}

/**
 * Records the Purchase, then enrolls the buyer (Individual Purchase) or
 * creates Seats on their team (Team Licence). Throws like `enrollStudent`
 * when an Individual Purchase can't enroll the buyer.
 */
export async function buyCourse(
  db: Db,
  userId: number,
  courseId: number,
  choice: PurchaseChoice,
  notifications: Notifications,
  now: Date
) {
  const purchase = db
    .insert(purchases)
    .values({
      userId,
      courseId,
      amountPaid: choice.amountPaid,
      country: choice.country,
      createdAt: now.toISOString(),
    })
    .returning()
    .get();

  if (choice.kind === "individual_purchase") {
    const enrollment = await enrollStudent(
      db,
      userId,
      courseId,
      notifications,
      now
    );
    return { purchase, enrollment, seats: [] };
  }

  const team = getOrCreateTeamForUser(db, userId);
  const seats = createSeats(db, team.id, courseId, purchase.id, choice.seats);
  return { purchase, enrollment: null, seats };
}
