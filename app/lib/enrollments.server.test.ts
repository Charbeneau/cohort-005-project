import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { enrollStudent } from "./enrollments.server";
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

describe("enrolling", () => {
  it("enrolls the Student on the course", async () => {
    const enrollment = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      NOW
    );

    expect(enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      enrolledAt: NOW.toISOString(),
      completedAt: null,
    });
  });

  it("refuses a Student who is already enrolled", async () => {
    await enrollStudent(db, base.user.id, base.course.id, notifications, NOW);

    await expect(
      enrollStudent(db, base.user.id, base.course.id, notifications, NOW)
    ).rejects.toThrow("User is already enrolled in this course");
  });

  it("refuses a course that doesn't exist", async () => {
    await expect(
      enrollStudent(db, base.user.id, 9999, notifications, NOW)
    ).rejects.toThrow("Course not found");
  });

  it("enrolls a Lapsed Student again", async () => {
    const lesson = addLesson();
    const first = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      NOW
    );
    db.insert(schema.lessonProgress)
      .values({
        userId: base.user.id,
        lessonId: lesson.id,
        status: schema.LessonProgressStatus.Completed,
      })
      .run();
    // A refund takes the Enrollment away but leaves the progress: Lapsed.
    db.delete(schema.enrollments)
      .where(eq(schema.enrollments.id, first.id))
      .run();

    const later = new Date(2026, 10, 1, 9, 0, 0);
    const again = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      later
    );

    expect(again).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      enrolledAt: later.toISOString(),
    });
    expect(again.id).not.toBe(first.id);
  });
});

describe("notifying the Instructor of a new Enrollment", () => {
  it("tells the course's Instructor which Student enrolled in which course", async () => {
    const enrollment = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      NOW
    );

    expect(notifications.triggers).toEqual([
      {
        kind: "new-enrollment",
        recipients: [
          {
            id: base.instructor.id,
            name: "Test Instructor",
            email: "instructor@example.com",
            avatarUrl: null,
          },
        ],
        actor: {
          id: base.user.id,
          name: "Test User",
          email: "test@example.com",
          avatarUrl: null,
        },
        data: {
          enrollmentId: enrollment.id,
          courseId: base.course.id,
          courseTitle: "Test Course",
          studentName: "Test User",
          url: `/instructor/${base.course.id}/students`,
        },
        idempotencyKey: `new-enrollment:${enrollment.id}`,
      },
    ]);
  });

  it("tells the Instructor again when a Lapsed Student enrolls again", async () => {
    const first = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      NOW
    );
    db.delete(schema.enrollments)
      .where(eq(schema.enrollments.id, first.id))
      .run();

    const again = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      notifications,
      NOW
    );

    expect(notifications.triggers.map((t) => t.idempotencyKey)).toEqual([
      `new-enrollment:${first.id}`,
      `new-enrollment:${again.id}`,
    ]);
  });

  it("doesn't tell the Instructor about enrolling in their own course", async () => {
    await enrollStudent(
      db,
      base.instructor.id,
      base.course.id,
      notifications,
      NOW
    );

    expect(notifications.triggers).toEqual([]);
  });

  it("still enrolls the Student when the Notification fails", async () => {
    const failing = fakeNotifications({ failWith: new Error("Knock is down") });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const enrollment = await enrollStudent(
      db,
      base.user.id,
      base.course.id,
      failing,
      NOW
    );

    expect(enrollment.userId).toBe(base.user.id);
    error.mockRestore();
  });
});

function addLesson() {
  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();
  return db
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Lesson 1", position: 1 })
    .returning()
    .get();
}
