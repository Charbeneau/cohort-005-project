import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { createComment, deleteComment, updateComment } from "./comments.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  lessonId = db
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Lesson 1", position: 1 })
    .returning()
    .get().id;
});

describe("creating a Discussion Question", () => {
  it("posts a trimmed top-level comment on the lesson", () => {
    const question = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  How do I start?  ",
      NOW
    );

    expect(question).toMatchObject({
      userId: base.user.id,
      lessonId,
      parentId: null,
      body: "How do I start?",
      createdAt: NOW.toISOString(),
      deletedAt: null,
    });
  });

  it("refuses an empty comment", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, null, "   ", NOW)
    ).toThrow("Comment cannot be empty");
  });

  it("refuses a comment over 5000 characters", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, null, "x".repeat(5001), NOW)
    ).toThrow("Comment must be 5000 characters or fewer");
  });

  it("refuses a comment on a lesson that doesn't exist", () => {
    expect(() =>
      createComment(db, base.user.id, 9999, null, "Hello", NOW)
    ).toThrow("Lesson not found");
  });
});

describe("creating a Discussion Reply", () => {
  function askQuestion() {
    return createComment(db, base.user.id, lessonId, null, "Why?", NOW);
  }

  it("posts a reply under the Discussion Question", () => {
    const question = askQuestion();

    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because.",
      NOW
    );

    expect(reply).toMatchObject({
      userId: base.instructor.id,
      lessonId,
      parentId: question.id,
      body: "Because.",
    });
  });

  it("refuses a reply to a comment that doesn't exist", () => {
    expect(() =>
      createComment(db, base.instructor.id, lessonId, 9999, "Hi", NOW)
    ).toThrow("Parent comment not found");
  });

  it("refuses a reply posted to a different lesson from its question", () => {
    const question = askQuestion();
    const otherLessonId = db
      .insert(schema.lessons)
      .values({ moduleId: 1, title: "Lesson 2", position: 2 })
      .returning()
      .get().id;

    expect(() =>
      createComment(
        db,
        base.instructor.id,
        otherLessonId,
        question.id,
        "Hi",
        NOW
      )
    ).toThrow("Parent comment belongs to a different lesson");
  });

  it("refuses a reply to a reply", () => {
    const question = askQuestion();
    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because.",
      NOW
    );

    expect(() =>
      createComment(db, base.user.id, lessonId, reply.id, "Thanks", NOW)
    ).toThrow("Replies can only be one level deep");
  });
});

describe("editing a comment", () => {
  it("lets the author change the body and marks it edited", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);

    const edited = updateComment(db, question.id, base.user.id, " Hello ", NOW);

    expect(edited).toMatchObject({
      body: "Hello",
      editedAt: NOW.toISOString(),
    });
  });

  it("refuses an edit by someone other than the author", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);

    expect(() =>
      updateComment(db, question.id, base.instructor.id, "Hello", NOW)
    ).toThrow("You can only edit your own comments");
  });
});

describe("deleting a comment", () => {
  const LATER = new Date(2026, 9, 7, 9, 0, 0);

  it("soft deletes the author's own comment, keeping its body", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);

    const deleted = deleteComment(db, question.id, base.user.id, false, LATER);

    expect(deleted).toMatchObject({
      id: question.id,
      body: "Hi",
      deletedAt: LATER.toISOString(),
    });
  });

  it("lets staff delete someone else's comment", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);

    const deleted = deleteComment(
      db,
      question.id,
      base.instructor.id,
      true,
      LATER
    );

    expect(deleted.deletedAt).toBe(LATER.toISOString());
  });

  it("refuses a non-staff user deleting someone else's comment", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);

    expect(() =>
      deleteComment(db, question.id, base.instructor.id, false, LATER)
    ).toThrow("You can only delete your own comments");
  });

  it("leaves an already deleted comment's deletion time alone", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);
    deleteComment(db, question.id, base.user.id, false, NOW);

    const again = deleteComment(db, question.id, base.user.id, false, LATER);

    expect(again.deletedAt).toBe(NOW.toISOString());
  });

  it("keeps replies under a deleted Discussion Question", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Hi", NOW);
    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Hello",
      NOW
    );

    deleteComment(db, question.id, base.user.id, false, LATER);

    expect(() =>
      updateComment(db, reply.id, base.instructor.id, "Hello again", LATER)
    ).not.toThrow();
  });

  it("refuses to delete a comment that doesn't exist", () => {
    expect(() => deleteComment(db, 9999, base.user.id, true, LATER)).toThrow(
      "Comment not found"
    );
  });
});
