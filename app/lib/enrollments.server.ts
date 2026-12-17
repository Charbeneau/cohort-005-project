import { and, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { courses, enrollments } from "~/db/schema";

// ─── Enrollment ───
// Putting a Student on a course, from an Individual Purchase or a Claimed Seat.
// A Lapsed Student (Enrollment taken away by a refund, progress kept) gets a
// new Enrollment the same way.
//
// Takes the database first and `now` last, so tests can hand in an in-memory
// database and a fixed clock.

type Db = BetterSQLite3Database<typeof schema>;

function findEnrollment(db: Db, userId: number, courseId: number) {
  return db
    .select()
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
}

/**
 * Enrolls the Student on the course. Throws an Error with a user-facing
 * message if they are already enrolled or the course doesn't exist.
 */
export function enrollStudent(
  db: Db,
  userId: number,
  courseId: number,
  now: Date
) {
  if (findEnrollment(db, userId, courseId)) {
    throw new Error("User is already enrolled in this course");
  }

  const course = db
    .select({ id: courses.id })
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();
  if (!course) {
    throw new Error("Course not found");
  }

  return db
    .insert(enrollments)
    .values({ userId, courseId, enrolledAt: now.toISOString() })
    .returning()
    .get();
}
