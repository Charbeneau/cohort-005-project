import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import {
  getBookmarksForStudent,
  getNote,
  getNotesForStudent,
  isBookmarked,
  saveNote,
  toggleBookmark,
} from "./bookmarks-and-notes.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);
const LATER = new Date(2026, 9, 7, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let otherLessonId: number;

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
  otherLessonId = db
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Lesson 2", position: 2 })
    .returning()
    .get().id;
});

describe("toggling a Bookmark", () => {
  it("adds a Bookmark, then removes it", () => {
    expect(toggleBookmark(db, base.user.id, lessonId)).toBe(true);
    expect(isBookmarked(db, base.user.id, lessonId)).toBe(true);

    expect(toggleBookmark(db, base.user.id, lessonId)).toBe(false);
    expect(isBookmarked(db, base.user.id, lessonId)).toBe(false);
  });

  it("only touches the Student's own Bookmark", () => {
    toggleBookmark(db, base.instructor.id, lessonId);
    toggleBookmark(db, base.user.id, lessonId);
    toggleBookmark(db, base.user.id, lessonId);

    expect(isBookmarked(db, base.instructor.id, lessonId)).toBe(true);
  });
});

describe("saving a Note", () => {
  it("creates the Note with the body trimmed", () => {
    saveNote(db, base.user.id, lessonId, "  remember this  ", NOW);

    expect(getNote(db, base.user.id, lessonId)).toEqual({
      body: "remember this",
      updatedAt: NOW.toISOString(),
    });
  });

  it("updates the one Note rather than adding a second", () => {
    saveNote(db, base.user.id, lessonId, "first", NOW);
    saveNote(db, base.user.id, lessonId, "second", LATER);

    expect(getNote(db, base.user.id, lessonId)).toEqual({
      body: "second",
      updatedAt: LATER.toISOString(),
    });
    expect(db.select().from(schema.notes).all()).toHaveLength(1);
  });

  it("deletes the Note when the body is empty or whitespace", () => {
    saveNote(db, base.user.id, lessonId, "first", NOW);
    saveNote(db, base.user.id, lessonId, "   ", LATER);

    expect(getNote(db, base.user.id, lessonId)).toBeUndefined();
  });

  it("does nothing when clearing a Note that does not exist", () => {
    saveNote(db, base.user.id, lessonId, "", NOW);

    expect(db.select().from(schema.notes).all()).toHaveLength(0);
  });
});

describe("listing a Student's saved Lessons", () => {
  it("lists Bookmarks newest first, with the Lesson they point at", () => {
    db.insert(schema.bookmarks)
      .values([
        { userId: base.user.id, lessonId, createdAt: NOW.toISOString() },
        {
          userId: base.user.id,
          lessonId: otherLessonId,
          createdAt: LATER.toISOString(),
        },
        { userId: base.instructor.id, lessonId },
      ])
      .run();

    expect(
      getBookmarksForStudent(db, base.user.id).map((row) => ({
        lessonTitle: row.lessonTitle,
        moduleTitle: row.moduleTitle,
        courseSlug: row.courseSlug,
      }))
    ).toEqual([
      {
        lessonTitle: "Lesson 2",
        moduleTitle: "Basics",
        courseSlug: "test-course",
      },
      {
        lessonTitle: "Lesson 1",
        moduleTitle: "Basics",
        courseSlug: "test-course",
      },
    ]);
  });

  it("lists only the Student's own Notes, most recently edited first", () => {
    saveNote(db, base.user.id, lessonId, "older", NOW);
    saveNote(db, base.user.id, otherLessonId, "newer", LATER);
    saveNote(db, base.instructor.id, lessonId, "not mine", LATER);

    expect(getNotesForStudent(db, base.user.id).map((row) => row.body)).toEqual(
      ["newer", "older"]
    );
  });
});
