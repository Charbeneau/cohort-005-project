import { describe, it, expect } from "vitest";
import type { FeedNotification } from "./notification-feed";
import { presentNotification } from "./notification-presenter";

function discussionReply(
  overrides: Partial<FeedNotification> = {}
): FeedNotification {
  return {
    id: "msg_1",
    kind: "discussion-reply",
    data: {
      commentId: 42,
      questionId: 7,
      lessonId: 9,
      lessonTitle: "Getting started",
      courseSlug: "intro-to-typescript",
      courseTitle: "Intro to TypeScript",
      snippet: "Run the setup script first.",
      url: "/courses/intro-to-typescript/lessons/9#comment-42",
    },
    actor: { name: "Sam Lee", avatarUrl: "https://avatars.example/sam.png" },
    sentAt: "2026-10-06T12:00:00.000Z",
    readAt: null,
    seenAt: null,
    ...overrides,
  };
}

describe("presenting a Discussion Reply Notification", () => {
  it("says who replied, and on which lesson", () => {
    const row = presentNotification(discussionReply());

    expect(row?.title).toBe("Sam Lee replied to your Discussion Question");
    expect(row?.context).toBe("Getting started");
  });

  it("shows the reply as the snippet", () => {
    expect(presentNotification(discussionReply())?.snippet).toBe(
      "Run the setup script first."
    );
  });

  it("carries the Discussion icon and the replier's avatar", () => {
    const row = presentNotification(discussionReply());

    expect(row?.icon).toBe("discussion");
    expect(row?.avatar).toEqual({
      type: "actor",
      name: "Sam Lee",
      avatarUrl: "https://avatars.example/sam.png",
    });
  });

  it("links to the reply on the lesson", () => {
    expect(presentNotification(discussionReply())?.href).toBe(
      "/courses/intro-to-typescript/lessons/9#comment-42"
    );
  });

  it("is unread until it has been read", () => {
    expect(presentNotification(discussionReply())?.unread).toBe(true);
    expect(
      presentNotification(
        discussionReply({ readAt: "2026-10-06T13:00:00.000Z" })
      )?.unread
    ).toBe(false);
  });

  it("falls back to the Cadence avatar when the sender is unknown", () => {
    expect(presentNotification(discussionReply({ actor: null }))).toMatchObject(
      {
        title: "Someone replied to your Discussion Question",
        avatar: { type: "cadence" },
      }
    );
  });

  it("shows nothing for a Notification missing what its row needs", () => {
    expect(
      presentNotification(discussionReply({ data: { commentId: 42 } }))
    ).toBeNull();
  });
});

function newEnrollment(
  overrides: Partial<FeedNotification> = {}
): FeedNotification {
  return {
    id: "msg_2",
    kind: "new-enrollment",
    data: {
      enrollmentId: 31,
      courseId: 5,
      courseTitle: "Intro to TypeScript",
      studentName: "Robin Park",
      url: "/instructor/5/students",
    },
    actor: {
      name: "Robin Park",
      avatarUrl: "https://avatars.example/robin.png",
    },
    sentAt: "2026-10-06T12:00:00.000Z",
    readAt: null,
    seenAt: null,
    ...overrides,
  };
}

describe("presenting a New Enrollment Notification", () => {
  it("says which Student enrolled in which course", () => {
    const row = presentNotification(newEnrollment());

    expect(row?.title).toBe("Robin Park enrolled in Intro to TypeScript");
    expect(row?.context).toBe("Intro to TypeScript");
  });

  it("carries the Enrollment icon and the Student's avatar", () => {
    const row = presentNotification(newEnrollment());

    expect(row?.icon).toBe("enrollment");
    expect(row?.avatar).toEqual({
      type: "actor",
      name: "Robin Park",
      avatarUrl: "https://avatars.example/robin.png",
    });
  });

  it("links to the course's Students", () => {
    expect(presentNotification(newEnrollment())?.href).toBe(
      "/instructor/5/students"
    );
  });

  it("shows nothing for a Notification missing what its row needs", () => {
    expect(
      presentNotification(newEnrollment({ data: { enrollmentId: 31 } }))
    ).toBeNull();
  });
});

describe("presenting a Notification of an unknown kind", () => {
  it("shows nothing rather than a broken row", () => {
    expect(
      presentNotification(discussionReply({ kind: "something-new" }))
    ).toBeNull();
  });
});
