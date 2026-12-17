import { and, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { courses, enrollments, users } from "~/db/schema";
import {
  notify,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";

// ─── Enrollment ───
// Putting a Student on a course, from an Individual Purchase or a Claimed Seat.
// A Lapsed Student (Enrollment taken away by a refund, progress kept) gets a
// new Enrollment the same way. The course's Instructor gets a
// `new-enrollment` Notification (off until they opt in), sent best effort
// after the Enrollment is written.
//
// Takes the database first and `now` last, so tests can hand in an in-memory
// database and a fixed clock; the Notifications port goes just before `now`.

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

function findPerson(db: Db, userId: number): NotificationPerson | undefined {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.id, userId))
    .get();
}

/**
 * Enrolls the Student on the course and tells the course's Instructor.
 * Throws an Error with a user-facing message if they are already enrolled or
 * the course doesn't exist.
 */
export async function enrollStudent(
  db: Db,
  userId: number,
  courseId: number,
  notifications: Notifications,
  now: Date
) {
  if (findEnrollment(db, userId, courseId)) {
    throw new Error("User is already enrolled in this course");
  }

  const course = db
    .select({
      id: courses.id,
      title: courses.title,
      instructorId: courses.instructorId,
    })
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();
  if (!course) {
    throw new Error("Course not found");
  }

  const enrollment = db
    .insert(enrollments)
    .values({ userId, courseId, enrolledAt: now.toISOString() })
    .returning()
    .get();

  // A Notification is for something someone else did: an Instructor
  // enrolling in their own course isn't news to them.
  const student = findPerson(db, userId);
  const instructor = findPerson(db, course.instructorId);
  if (student && instructor && instructor.id !== student.id) {
    await notify(notifications, {
      kind: "new-enrollment",
      recipients: [instructor],
      actor: student,
      data: {
        enrollmentId: enrollment.id,
        courseId: course.id,
        courseTitle: course.title,
        studentName: student.name,
        url: `/instructor/${course.id}/students`,
      },
      // A Lapsed Student enrolling again is a new Enrollment, so a new key.
      idempotencyKey: `new-enrollment:${enrollment.id}`,
    });
  }

  return enrollment;
}
