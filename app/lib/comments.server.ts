import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { comments, courses, lessons, modules, users } from "~/db/schema";
import { MAX_COMMENT_LENGTH, MIN_COMMENT_LENGTH } from "~/lib/comments";
import {
  archiveNotificationsForComment,
  notify,
  type NotificationPerson,
  type Notifications,
} from "~/lib/notifications.server";

// ─── Comments ───
// Posting, editing and deleting comments in a lesson's discussion: Discussion
// Questions (top level) and Discussion Replies (one level deep). Shared by the
// lesson page and the instructor questions page.
//
// Every function takes the database first and `now` last, so tests can hand in
// an in-memory database and a fixed clock. Posting also takes the
// Notifications port (just before `now`), so tests can hand in the fake.

type Db = BetterSQLite3Database<typeof schema>;

function getCommentById(db: Db, commentId: number) {
  return db.select().from(comments).where(eq(comments.id, commentId)).get();
}

function getLesson(db: Db, lessonId: number) {
  return db
    .select({
      lessonId: lessons.id,
      lessonTitle: lessons.title,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      instructorId: courses.instructorId,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
}

function getPerson(db: Db, userId: number): NotificationPerson | undefined {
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

const SNIPPET_LENGTH = 140;

/** The comment as one short line, for a Notification row. */
function toSnippet(body: string) {
  const oneLine = body.replace(/\s+/g, " ").trim();
  return oneLine.length > SNIPPET_LENGTH
    ? `${oneLine.slice(0, SNIPPET_LENGTH - 1).trimEnd()}…`
    : oneLine;
}

function assertValidBody(body: string) {
  const trimmed = body.trim();
  if (trimmed.length < MIN_COMMENT_LENGTH) {
    throw new Error("Comment cannot be empty");
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw new Error(
      `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`
    );
  }
  return trimmed;
}

/**
 * Posts a Discussion Question (`parentId` null) or a Discussion Reply, then
 * notifies whoever it concerns. Throws an Error with a user-facing message
 * when the comment is refused; a failed Notification never fails the post.
 */
export async function createComment(
  db: Db,
  userId: number,
  lessonId: number,
  parentId: number | null,
  body: string,
  notifications: Notifications,
  now: Date
) {
  const trimmed = assertValidBody(body);

  const lesson = getLesson(db, lessonId);
  if (!lesson) {
    throw new Error("Lesson not found");
  }

  let parent: Comment | undefined;
  if (parentId !== null) {
    parent = getCommentById(db, parentId);
    if (!parent) {
      throw new Error("Parent comment not found");
    }
    if (parent.lessonId !== lessonId) {
      throw new Error("Parent comment belongs to a different lesson");
    }
    if (parent.parentId !== null) {
      throw new Error("Replies can only be one level deep");
    }
  }

  const comment = db
    .insert(comments)
    .values({
      userId,
      lessonId,
      parentId,
      body: trimmed,
      createdAt: now.toISOString(),
    })
    .returning()
    .get();

  if (parent) {
    await notifyDiscussionReply(db, notifications, lesson, parent, comment);
  } else {
    await notifyDiscussionQuestion(db, notifications, lesson, comment);
  }

  return comment;
}

type Lesson = NonNullable<ReturnType<typeof getLesson>>;
type Comment = typeof comments.$inferSelect;

// A Discussion Question notifies the course's Instructor. A top-level comment
// by the Instructor isn't a Discussion Question (see GLOSSARY.md); anyone
// else's is, a Platform Admin's included.
async function notifyDiscussionQuestion(
  db: Db,
  notifications: Notifications,
  lesson: Lesson,
  question: Comment
) {
  if (question.userId === lesson.instructorId) return;

  const instructor = getPerson(db, lesson.instructorId);
  const asker = getPerson(db, question.userId);
  if (!instructor || !asker) return;

  await notify(notifications, {
    kind: "discussion-question",
    recipients: [instructor],
    actor: asker,
    data: {
      commentId: question.id,
      lessonId: lesson.lessonId,
      lessonTitle: lesson.lessonTitle,
      courseSlug: lesson.courseSlug,
      courseTitle: lesson.courseTitle,
      snippet: toSnippet(question.body),
      url: `/courses/${lesson.courseSlug}/lessons/${lesson.lessonId}#comment-${question.id}`,
    },
    idempotencyKey: `discussion-question:${question.id}`,
  });
}

// A Discussion Reply notifies the Discussion Question's author only, and
// never about their own reply. A top-level comment by the course's
// Instructor isn't a Discussion Question (see GLOSSARY.md), so replies under
// it notify nobody.
async function notifyDiscussionReply(
  db: Db,
  notifications: Notifications,
  lesson: Lesson,
  question: Comment,
  reply: Comment
) {
  if (question.userId === lesson.instructorId) return;
  if (reply.userId === question.userId) return;

  const author = getPerson(db, question.userId);
  const replier = getPerson(db, reply.userId);
  if (!author || !replier) return;

  await notify(notifications, {
    kind: "discussion-reply",
    recipients: [author],
    actor: replier,
    data: {
      commentId: reply.id,
      questionId: question.id,
      lessonId: lesson.lessonId,
      lessonTitle: lesson.lessonTitle,
      courseSlug: lesson.courseSlug,
      courseTitle: lesson.courseTitle,
      snippet: toSnippet(reply.body),
      url: `/courses/${lesson.courseSlug}/lessons/${lesson.lessonId}#comment-${reply.id}`,
    },
    idempotencyKey: `discussion-reply:${reply.id}`,
  });
}

/** Changes the body of the author's own comment and marks it edited. */
export function updateComment(
  db: Db,
  commentId: number,
  userId: number,
  body: string,
  now: Date
) {
  const trimmed = assertValidBody(body);

  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.deletedAt !== null) {
    throw new Error("Comment has been deleted");
  }
  if (existing.userId !== userId) {
    throw new Error("You can only edit your own comments");
  }

  return db
    .update(comments)
    .set({ body: trimmed, editedAt: now.toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();
}

/**
 * Soft deletes a comment by setting `deletedAt`. The author may delete their
 * own; staff (the course's Instructor or a Platform Admin) may delete anyone's.
 * Replies under a deleted Discussion Question are left alone. Deleting an
 * already deleted comment changes nothing.
 *
 * The comment's own Notification is archived so it leaves the feed. The
 * Notifications of replies under a deleted Discussion Question stay, as the
 * replies themselves stay visible.
 */
export async function deleteComment(
  db: Db,
  commentId: number,
  userId: number,
  isStaff: boolean,
  notifications: Notifications,
  now: Date
) {
  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.userId !== userId && !isStaff) {
    throw new Error("You can only delete your own comments");
  }
  if (existing.deletedAt !== null) {
    return existing;
  }

  const deleted = db
    .update(comments)
    .set({ deletedAt: now.toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();

  await archiveNotificationsForComment(notifications, commentId);

  return deleted;
}
