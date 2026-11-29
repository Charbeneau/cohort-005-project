// PROTOTYPE, throwaway. Answers "What does the Notification Feed look like in
// Cadence?" (Charbeneau/cohort-005-project#33). Lives on
// prototype/notification-feed only.
//
// Builds a fake Notification Feed for the DevUI-selected user, shaped like
// Knock's headless feed response (entries + meta counts), using real names
// from the seeded DB so the rows read realistically. Nothing is persisted.
import { db } from "~/db";
import { users, courses, modules, lessons, UserRole } from "~/db/schema";
import { eq } from "drizzle-orm";

export type NotificationKind =
  | "refund-approved"
  | "refund-declined"
  | "open-refund-request"
  | "seat-claimed"
  | "new-enrollment"
  | "discussion-question"
  | "discussion-reply";

export type FeedEntry = {
  id: string;
  kind: NotificationKind;
  inserted_at: string;
  seen_at: string | null;
  read_at: string | null;
  actor: { name: string; avatarUrl: string | null } | null;
  title: string; // one-line headline
  body: string | null; // snippet / decision note / detail
  context: string; // course · lesson etc.
  href: string | null; // null = target no longer exists
  deleted?: boolean; // the source comment was deleted (open question from #29)
};

export type FeedResponse = {
  entries: FeedEntry[];
  meta: { unread_count: number; unseen_count: number; total_count: number };
};

function ago(minutes: number) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

export function buildPrototypeFeed(
  userId: number,
  isTeamAdmin: boolean,
  volume?: number
): FeedResponse {
  const me = db.select().from(users).where(eq(users.id, userId)).get();
  if (!me) return { entries: [], meta: { unread_count: 0, unseen_count: 0, total_count: 0 } };

  const others = db.select().from(users).all().filter((u) => u.id !== userId);
  const person = (i: number) => {
    const u = others[i % Math.max(others.length, 1)];
    return u ? { name: u.name, avatarUrl: u.avatarUrl ?? null } : { name: "Someone", avatarUrl: null };
  };

  const allCourses = db.select().from(courses).all();
  const myCourses = allCourses.filter((c) => c.instructorId === userId);
  const course = (i: number) =>
    (me.role === UserRole.Instructor && myCourses.length ? myCourses : allCourses)[i % Math.max(allCourses.length, 1)] ??
    { id: 0, title: "Some course", slug: "some-course" };

  const firstLesson = (courseId: number) =>
    db
      .select({ id: lessons.id, title: lessons.title })
      .from(lessons)
      .innerJoin(modules, eq(lessons.moduleId, modules.id))
      .where(eq(modules.courseId, courseId))
      .get() ?? { id: 0, title: "Some lesson" };

  // Most specific place: the lesson, scrolled to the comment (anchor is TBD in the real build).
  let commentId = 500;
  const lessonHref = (c: { slug: string; id: number }) =>
    `/courses/${c.slug}/lessons/${firstLesson(c.id).id}#comment-${++commentId}`;

  const e: FeedEntry[] = [];
  let n = 0;
  const add = (
    entry: Omit<FeedEntry, "id" | "seen_at" | "read_at">,
    state: "unseen" | "seen" | "read"
  ) => {
    e.push({
      ...entry,
      id: `proto-${++n}`,
      seen_at: state === "unseen" ? null : entry.inserted_at,
      read_at: state === "read" ? entry.inserted_at : null,
    });
  };

  if (me.role === UserRole.Admin) {
    // Platform Admin: Open Refund Requests (+ a Discussion Reply to their own question)
    const reasons = [
      "The course wasn't what I expected from the description.",
      "Bought it twice by mistake.",
      "Not enough time to take it this quarter.",
    ];
    [5, 95, 60 * 26].forEach((m, i) => {
      const c = course(i);
      add(
        {
          kind: "open-refund-request",
          inserted_at: ago(m),
          actor: person(i),
          title: `${person(i).name} asked for a refund`,
          body: `$${[49, 129, 79][i]} · “${reasons[i]}”`,
          context: c.title,
          href: `/admin/refunds?status=open#refund-request-${100 + i}`,
        },
        i === 0 ? "unseen" : i === 1 ? "seen" : "read"
      );
    });
  }

  if (me.role === UserRole.Instructor) {
    const c0 = course(0);
    const c1 = course(1);
    add(
      {
        kind: "discussion-question",
        inserted_at: ago(12),
        actor: person(0),
        title: `${person(0).name} asked a question`,
        body: "When you call the loader here, does it re-run on every navigation or only when the params change?",
        context: `${c0.title} · ${firstLesson(c0.id).title}`,
        href: lessonHref(c0),
      },
      "unseen"
    );
    add(
      {
        kind: "new-enrollment",
        inserted_at: ago(40),
        actor: person(1),
        title: `${person(1).name} enrolled`,
        body: null,
        context: c1.title,
        href: `/instructor/${c1.id}/students#student-${others[1]?.id ?? 0}`,
      },
      "unseen"
    );
    add(
      {
        kind: "discussion-question",
        inserted_at: ago(60 * 5),
        actor: person(2),
        title: `${person(2).name} asked a question`,
        body: null,
        context: `${c0.title} · ${firstLesson(c0.id).title}`,
        href: null,
        deleted: true,
      },
      "seen"
    );
    add(
      {
        kind: "discussion-question",
        inserted_at: ago(60 * 30),
        actor: person(3),
        title: `${person(3).name} asked a question`,
        body: "Is there a recording of the live session from week 2?",
        context: `${c1.title} · ${firstLesson(c1.id).title}`,
        href: lessonHref(c1),
      },
      "read"
    );
  }

  if (me.role === UserRole.Student) {
    const c0 = course(0);
    const c1 = course(1);
    add(
      {
        kind: "discussion-reply",
        inserted_at: ago(3),
        actor: person(0),
        title: `${person(0).name} replied to your question`,
        body: "Good catch: it only re-runs when the params change, or after an action.",
        context: `${c0.title} · ${firstLesson(c0.id).title}`,
        href: lessonHref(c0),
      },
      "unseen"
    );
    add(
      {
        kind: "refund-approved",
        inserted_at: ago(60 * 3),
        actor: null,
        title: "Your Refund Request was approved",
        body: "Note from Cadence: “Sorry it wasn't a fit. Refund is on its way.”",
        context: c1.title,
        href: `/courses/${c1.slug}`,
      },
      "seen"
    );
    add(
      {
        kind: "refund-declined",
        inserted_at: ago(60 * 24 * 6),
        actor: null,
        title: "Your Refund Request was declined",
        body: "Note from Cadence: “You've completed 80% of the course.” You can ask again.",
        context: c0.title,
        href: `/courses/${c0.slug}`,
      },
      "read"
    );
  }

  if (isTeamAdmin) {
    const c = course(2);
    add(
      {
        kind: "seat-claimed",
        inserted_at: ago(20),
        actor: person(4),
        title: `${person(4).name} claimed a Seat`,
        body: "3 of 10 Seats left",
        context: c.title,
        href: `/team#member-${others[4]?.id ?? 0}`,
      },
      "unseen"
    );
    add(
      {
        kind: "seat-claimed",
        inserted_at: ago(60 * 50),
        actor: person(5),
        title: `${person(5).name} claimed a Seat`,
        body: "4 of 10 Seats left",
        context: c.title,
        href: `/team#member-${others[5]?.id ?? 0}`,
      },
      "read"
    );
  }

  // Pad out to `volume` by repeating this role's Notifications further back in
  // time, spread over ~60 days. Newest ~6 unseen, next ~10 seen-but-unread.
  if (volume && e.length && e.length < volume) {
    const base = e.filter((x) => !x.deleted);
    const extra: FeedEntry[] = [];
    for (let i = e.length; i < volume; i++) {
      const src = base[i % base.length];
      const minutes = 60 * 2 + Math.round((i / volume) * 60 * 24 * 60) + (i % 7) * 13;
      const actor = src.actor ? person(i) : null;
      extra.push({
        ...src,
        id: `proto-${++n}`,
        inserted_at: ago(minutes),
        actor,
        title: actor ? src.title.replace(src.actor!.name, actor.name) : src.title,
        seen_at: null,
        read_at: null,
      });
    }
    e.push(...extra);
    e.sort((a, b) => b.inserted_at.localeCompare(a.inserted_at));
    e.forEach((x, i) => {
      x.seen_at = i < 6 ? null : x.inserted_at;
      x.read_at = i < 16 ? null : x.inserted_at;
    });
  }

  // Decision (#33): a Notification whose comment was deleted disappears.
  const live = e.filter((x) => !x.deleted);
  e.length = 0;
  e.push(...live);

  e.sort((a, b) => b.inserted_at.localeCompare(a.inserted_at));
  return {
    entries: e,
    meta: {
      unread_count: e.filter((x) => !x.read_at).length,
      unseen_count: e.filter((x) => !x.seen_at).length,
      total_count: e.length,
    },
  };
}
