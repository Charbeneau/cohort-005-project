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

describe("presenting a Notification of an unknown kind", () => {
  it("shows nothing rather than a broken row", () => {
    expect(
      presentNotification(discussionReply({ kind: "something-new" }))
    ).toBeNull();
  });
});

function discussionQuestion(
  overrides: Partial<FeedNotification> = {}
): FeedNotification {
  return {
    id: "msg_2",
    kind: "discussion-question",
    data: {
      commentId: 7,
      lessonId: 9,
      lessonTitle: "Getting started",
      courseSlug: "intro-to-typescript",
      courseTitle: "Intro to TypeScript",
      snippet: "How do I start?",
      url: "/courses/intro-to-typescript/lessons/9#comment-7",
    },
    actor: { name: "Ava Chen", avatarUrl: null },
    sentAt: "2026-10-06T12:00:00.000Z",
    readAt: null,
    seenAt: null,
    ...overrides,
  };
}

describe("presenting a Discussion Question Notification", () => {
  it("says who asked, on which lesson, with the question as the snippet", () => {
    expect(presentNotification(discussionQuestion())).toMatchObject({
      title: "Ava Chen asked a Discussion Question",
      context: "Getting started",
      snippet: "How do I start?",
    });
  });

  it("carries the Discussion icon and the asker's avatar", () => {
    const row = presentNotification(discussionQuestion());

    expect(row?.icon).toBe("discussion");
    expect(row?.avatar).toEqual({
      type: "actor",
      name: "Ava Chen",
      avatarUrl: null,
    });
  });

  it("links to the Discussion Question on the lesson", () => {
    expect(presentNotification(discussionQuestion())?.href).toBe(
      "/courses/intro-to-typescript/lessons/9#comment-7"
    );
  });

  it("shows nothing for a Notification missing what its row needs", () => {
    expect(
      presentNotification(discussionQuestion({ data: { commentId: 7 } }))
    ).toBeNull();
  });
});
