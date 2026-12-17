import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { enrollStudent } from "./enrollments.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

describe("enrolling", () => {
  it("enrolls the Student on the course", () => {
    const enrollment = enrollStudent(db, base.user.id, base.course.id, NOW);

    expect(enrollment).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      enrolledAt: NOW.toISOString(),
      completedAt: null,
    });
  });

  it("refuses a Student who is already enrolled", () => {
    enrollStudent(db, base.user.id, base.course.id, NOW);

    expect(() => enrollStudent(db, base.user.id, base.course.id, NOW)).toThrow(
      "User is already enrolled in this course"
    );
  });

  it("refuses a course that doesn't exist", () => {
    expect(() => enrollStudent(db, base.user.id, 9999, NOW)).toThrow(
      "Course not found"
    );
  });

  it("enrolls a Lapsed Student again", () => {
    const lesson = addLesson();
    const first = enrollStudent(db, base.user.id, base.course.id, NOW);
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
    const again = enrollStudent(db, base.user.id, base.course.id, later);

    expect(again).toMatchObject({
      userId: base.user.id,
      courseId: base.course.id,
      enrolledAt: later.toISOString(),
    });
    expect(again.id).not.toBe(first.id);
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
