import { describe, it, expect, beforeEach, vi } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { createComment, deleteComment, updateComment } from "./comments.server";
import { fakeNotifications } from "./notifications.server";

type TestDb = ReturnType<typeof createTestDb>;

const NOW = new Date(2026, 9, 6, 12, 0, 0);

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let lessonId: number;
let notifications: ReturnType<typeof fakeNotifications>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  notifications = fakeNotifications();

  const module = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get();

  lessonId = db
    .insert(schema.lessons)
    .values({ moduleId: module.id, title: "Getting started", position: 1 })
    .returning()
    .get().id;
});

describe("creating a Discussion Question", () => {
  it("posts a trimmed top-level comment on the lesson", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  How do I start?  ",
      notifications,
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

  it("refuses an empty comment", async () => {
    await expect(
      createComment(db, base.user.id, lessonId, null, "   ", notifications, NOW)
    ).rejects.toThrow("Comment cannot be empty");
  });

  it("refuses a comment over 5000 characters", async () => {
    await expect(
      createComment(
        db,
        base.user.id,
        lessonId,
        null,
        "x".repeat(5001),
        notifications,
        NOW
      )
    ).rejects.toThrow("Comment must be 5000 characters or fewer");
  });

  it("refuses a comment on a lesson that doesn't exist", async () => {
    await expect(
      createComment(db, base.user.id, 9999, null, "Hello", notifications, NOW)
    ).rejects.toThrow("Lesson not found");
  });
});

describe("creating a Discussion Reply", () => {
  async function askQuestion() {
    return await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?",
      notifications,
      NOW
    );
  }

  it("posts a reply under the Discussion Question", async () => {
    const question = await askQuestion();

    const reply = await createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because.",
      notifications,
      NOW
    );

    expect(reply).toMatchObject({
      userId: base.instructor.id,
      lessonId,
      parentId: question.id,
      body: "Because.",
    });
  });

  it("refuses a reply to a comment that doesn't exist", async () => {
    await expect(
      createComment(
        db,
        base.instructor.id,
        lessonId,
        9999,
        "Hi",
        notifications,
        NOW
      )
    ).rejects.toThrow("Parent comment not found");
  });

  it("refuses a reply posted to a different lesson from its question", async () => {
    const question = await askQuestion();
    const otherLessonId = db
      .insert(schema.lessons)
      .values({ moduleId: 1, title: "Lesson 2", position: 2 })
      .returning()
      .get().id;

    await expect(
      createComment(
        db,
        base.instructor.id,
        otherLessonId,
        question.id,
        "Hi",
        notifications,
        NOW
      )
    ).rejects.toThrow("Parent comment belongs to a different lesson");
  });

  it("refuses a reply to a reply", async () => {
    const question = await askQuestion();
    const reply = await createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because.",
      notifications,
      NOW
    );

    await expect(
      createComment(
        db,
        base.user.id,
        lessonId,
        reply.id,
        "Thanks",
        notifications,
        NOW
      )
    ).rejects.toThrow("Replies can only be one level deep");
  });
});

describe("editing a comment", () => {
  it("lets the author change the body and marks it edited", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );

    const edited = updateComment(db, question.id, base.user.id, " Hello ", NOW);

    expect(edited).toMatchObject({
      body: "Hello",
      editedAt: NOW.toISOString(),
    });
  });

  it("refuses an edit by someone other than the author", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );

    expect(() =>
      updateComment(db, question.id, base.instructor.id, "Hello", NOW)
    ).toThrow("You can only edit your own comments");
  });
});

describe("deleting a comment", () => {
  const LATER = new Date(2026, 9, 7, 9, 0, 0);

  it("soft deletes the author's own comment, keeping its body", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );

    const deleted = await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(deleted).toMatchObject({
      id: question.id,
      body: "Hi",
      deletedAt: LATER.toISOString(),
    });
  });

  it("lets staff delete someone else's comment", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );

    const deleted = await deleteComment(
      db,
      question.id,
      base.instructor.id,
      true,
      notifications,
      LATER
    );

    expect(deleted.deletedAt).toBe(LATER.toISOString());
  });

  it("refuses a non-staff user deleting someone else's comment", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );

    await expect(
      deleteComment(
        db,
        question.id,
        base.instructor.id,
        false,
        notifications,
        LATER
      )
    ).rejects.toThrow("You can only delete your own comments");
  });

  it("leaves an already deleted comment's deletion time alone", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );
    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      NOW
    );

    const again = await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(again.deletedAt).toBe(NOW.toISOString());
  });

  it("keeps replies under a deleted Discussion Question", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Hi",
      notifications,
      NOW
    );
    const reply = await createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Hello",
      notifications,
      NOW
    );

    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(() =>
      updateComment(db, reply.id, base.instructor.id, "Hello again", LATER)
    ).not.toThrow();
  });

  it("refuses to delete a comment that doesn't exist", async () => {
    await expect(
      deleteComment(db, 9999, base.user.id, true, notifications, LATER)
    ).rejects.toThrow("Comment not found");
  });
});

describe("taking a deleted comment's Notification out of the feed", () => {
  const LATER = new Date(2026, 9, 7, 9, 0, 0);

  async function askAndAnswer() {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do I start?",
      notifications,
      NOW
    );
    const reply = await createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Run the setup script first.",
      notifications,
      NOW
    );
    return { question, reply };
  }

  it("deleting a Discussion Question archives its Notification", async () => {
    const { question } = await askAndAnswer();

    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(notifications.archivedCommentIds).toContain(question.id);
  });

  it("deleting a Discussion Reply archives that reply's Notification", async () => {
    const { reply } = await askAndAnswer();

    await deleteComment(
      db,
      reply.id,
      base.instructor.id,
      false,
      notifications,
      LATER
    );

    expect(notifications.archivedCommentIds).toEqual([reply.id]);
  });

  it("deleting a Discussion Question leaves the Discussion Reply Notifications under it", async () => {
    const { question, reply } = await askAndAnswer();

    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(notifications.archivedCommentIds).toEqual([question.id]);
    expect(notifications.archivedCommentIds).not.toContain(reply.id);
  });

  it("deleting an already deleted comment archives nothing again", async () => {
    const { question } = await askAndAnswer();
    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      NOW
    );

    await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      notifications,
      LATER
    );

    expect(notifications.archivedCommentIds).toEqual([question.id]);
  });

  it("a refused deletion archives nothing", async () => {
    const { question } = await askAndAnswer();

    await expect(
      deleteComment(
        db,
        question.id,
        base.instructor.id,
        false,
        notifications,
        LATER
      )
    ).rejects.toThrow();

    expect(notifications.archivedCommentIds).toEqual([]);
  });

  it("still deletes the comment when archiving fails", async () => {
    const { question } = await askAndAnswer();
    const knockIsDown = fakeNotifications({
      failWith: new Error("Knock is down"),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const deleted = await deleteComment(
      db,
      question.id,
      base.user.id,
      false,
      knockIsDown,
      LATER
    );

    expect(deleted.deletedAt).toBe(LATER.toISOString());
  });

  it("editing a comment changes and archives no Notification", async () => {
    const { question, reply } = await askAndAnswer();
    const sentBefore = structuredClone(notifications.triggers);

    updateComment(db, question.id, base.user.id, "How do I begin?", LATER);
    updateComment(db, reply.id, base.instructor.id, "Run setup.", LATER);

    expect(notifications.triggers).toEqual(sentBefore);
    expect(notifications.archivedCommentIds).toEqual([]);
  });
});

describe("notifying on a Discussion Reply", () => {
  function addStudent(name: string) {
    return db
      .insert(schema.users)
      .values({
        name,
        email: `${name.toLowerCase()}@example.com`,
        role: schema.UserRole.Student,
        avatarUrl: `https://avatars.example/${name}.png`,
      })
      .returning()
      .get();
  }

  function replyTriggers() {
    return notifications.triggers.filter((t) => t.kind === "discussion-reply");
  }

  it("a reply by someone else notifies the Discussion Question's author", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do I start?",
      notifications,
      NOW
    );
    const sam = addStudent("Sam");

    const reply = await createComment(
      db,
      sam.id,
      lessonId,
      question.id,
      "  Run the setup script first.  ",
      notifications,
      NOW
    );

    expect(replyTriggers()).toEqual([
      {
        kind: "discussion-reply",
        recipients: [
          {
            id: base.user.id,
            name: "Test User",
            email: "test@example.com",
            avatarUrl: null,
          },
        ],
        actor: {
          id: sam.id,
          name: "Sam",
          email: "sam@example.com",
          avatarUrl: "https://avatars.example/Sam.png",
        },
        data: {
          commentId: reply.id,
          questionId: question.id,
          lessonId,
          lessonTitle: "Getting started",
          courseSlug: "test-course",
          courseTitle: "Test Course",
          snippet: "Run the setup script first.",
          url: `/courses/test-course/lessons/${lessonId}#comment-${reply.id}`,
        },
        idempotencyKey: `discussion-reply:${reply.id}`,
      },
    ]);
  });

  it("the author replying in their own Discussion Question notifies nobody", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do I start?",
      notifications,
      NOW
    );

    await createComment(
      db,
      base.user.id,
      lessonId,
      question.id,
      "Never mind, found it.",
      notifications,
      NOW
    );

    expect(replyTriggers()).toEqual([]);
  });

  it("still posts the reply when sending the Notification fails", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do I start?",
      notifications,
      NOW
    );
    const knockIsDown = fakeNotifications({
      failWith: new Error("Knock is down"),
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const reply = await createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Run the setup script first.",
      knockIsDown,
      NOW
    );

    expect(reply).toMatchObject({
      parentId: question.id,
      body: "Run the setup script first.",
    });
  });

  it("a reply under the Instructor's own top-level comment notifies nobody, because that comment isn't a Discussion Question", async () => {
    const announcement = await createComment(
      db,
      base.instructor.id,
      lessonId,
      null,
      "Welcome to the course!",
      notifications,
      NOW
    );

    await createComment(
      db,
      base.user.id,
      lessonId,
      announcement.id,
      "Thanks!",
      notifications,
      NOW
    );

    expect(notifications.triggers).toEqual([]);
  });

  it("posting a Discussion Question sends no Discussion Reply Notification", async () => {
    await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do I start?",
      notifications,
      NOW
    );

    expect(
      notifications.triggers.filter((t) => t.kind === "discussion-reply")
    ).toEqual([]);
  });
});

describe("notifying on a Discussion Question", () => {
  function addPlatformAdmin() {
    return db
      .insert(schema.users)
      .values({
        name: "Alex Rivera",
        email: "alex@example.com",
        role: schema.UserRole.Admin,
        avatarUrl: null,
      })
      .returning()
      .get();
  }

  it("a new Discussion Question notifies the course's Instructor", async () => {
    const question = await createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  How do I\n start?  ",
      notifications,
      NOW
    );

    expect(notifications.triggers).toEqual([
      {
        kind: "discussion-question",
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
          commentId: question.id,
          lessonId,
          lessonTitle: "Getting started",
          courseSlug: "test-course",
          courseTitle: "Test Course",
          snippet: "How do I start?",
          url: `/courses/test-course/lessons/${lessonId}#comment-${question.id}`,
        },
        idempotencyKey: `discussion-question:${question.id}`,
      },
    ]);
  });

  it("the Instructor's own top-level comment notifies nobody", async () => {
    await createComment(
      db,
      base.instructor.id,
      lessonId,
      null,
      "Welcome to the course!",
      notifications,
      NOW
    );

    expect(notifications.triggers).toEqual([]);
  });

  it("a Platform Admin's Discussion Question notifies the Instructor", async () => {
    const admin = addPlatformAdmin();

    await createComment(
      db,
      admin.id,
      lessonId,
      null,
      "Is this lesson up to date?",
      notifications,
      NOW
    );

    expect(notifications.triggers).toMatchObject([
      {
        kind: "discussion-question",
        recipients: [{ id: base.instructor.id }],
        actor: { id: admin.id, name: "Alex Rivera" },
      },
    ]);
  });
});
