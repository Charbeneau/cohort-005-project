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

function seatClaimed(
  overrides: Partial<FeedNotification> = {}
): FeedNotification {
  return {
    id: "msg_2",
    kind: "seat-claimed",
    data: {
      courseTitle: "Intro to TypeScript",
      seatsLeft: 3,
      url: "/team",
    },
    actor: { name: "Priya Shah", avatarUrl: "https://avatars.example/p.png" },
    sentAt: "2026-10-06T12:00:00.000Z",
    readAt: null,
    seenAt: null,
    ...overrides,
  };
}

describe("presenting a Seat claimed Notification", () => {
  it("says who claimed a Seat, on which course, and how many Seats are left", () => {
    expect(presentNotification(seatClaimed())).toMatchObject({
      title: "Priya Shah claimed a Seat",
      snippet: "3 Seats left",
      context: "Intro to TypeScript",
    });
  });

  it("says when one Seat, or none, is left", () => {
    expect(
      presentNotification(
        seatClaimed({ data: { courseTitle: "X", seatsLeft: 1, url: "/team" } })
      )?.snippet
    ).toBe("1 Seat left");
    expect(
      presentNotification(
        seatClaimed({ data: { courseTitle: "X", seatsLeft: 0, url: "/team" } })
      )?.snippet
    ).toBe("No Seats left");
  });

  it("carries the Team icon and the claimer's avatar", () => {
    const row = presentNotification(seatClaimed());

    expect(row?.icon).toBe("team");
    expect(row?.avatar).toEqual({
      type: "actor",
      name: "Priya Shah",
      avatarUrl: "https://avatars.example/p.png",
    });
  });

  it("links to the Team page", () => {
    expect(presentNotification(seatClaimed())?.href).toBe("/team");
  });

  it("shows nothing when it's missing the Seats left", () => {
    expect(
      presentNotification(seatClaimed({ data: { courseTitle: "X" } }))
    ).toBeNull();
  });
});

function refundNotification(
  kind: string,
  data: FeedNotification["data"],
  actor: FeedNotification["actor"] = { name: "Pat Admin", avatarUrl: null }
): FeedNotification {
  return {
    id: "msg_2",
    kind,
    data,
    actor,
    sentAt: "2026-10-06T12:00:00.000Z",
    readAt: null,
    seenAt: null,
  };
}

describe("presenting a Refund Request confirmation", () => {
  const confirmation = refundNotification(
    "refund-request-confirmed",
    {
      refundRequestId: 5,
      courseTitle: "Intro to TypeScript",
      amount: "$149.00",
      url: null,
    },
    null
  );

  it("says the request for this course and amount is under review", () => {
    expect(presentNotification(confirmation)).toMatchObject({
      title: "Your Refund Request is under review",
      snippet: "We have your Refund Request for $149.00.",
      context: "Intro to TypeScript",
    });
  });

  it("comes from Cadence, carries the Refund icon and goes nowhere", () => {
    expect(presentNotification(confirmation)).toMatchObject({
      icon: "refund",
      avatar: { type: "cadence" },
      href: null,
    });
  });
});

describe("presenting a decided Refund Request", () => {
  it("says an approved request was approved, with the note, and links to it", () => {
    const row = presentNotification(
      refundNotification("refund-request-approved", {
        refundRequestId: 5,
        courseTitle: "Intro to TypeScript",
        purchase: "Team Licence",
        amount: "$790.00",
        decisionNote: "Sorry it wasn't for you.",
        url: "/team",
      })
    );

    expect(row).toMatchObject({
      title: "Your Refund Request was approved",
      snippet: "Sorry it wasn't for you.",
      context: "Intro to TypeScript · Team Licence",
      icon: "refund",
      avatar: { type: "actor", name: "Pat Admin" },
      href: "/team",
    });
  });

  it("says the refund is on its way when an approval has no note", () => {
    const row = presentNotification(
      refundNotification("refund-request-approved", {
        refundRequestId: 5,
        courseTitle: "Intro to TypeScript",
        purchase: "Individual Purchase",
        amount: "$149.00",
        decisionNote: null,
        url: "/settings",
      })
    );

    expect(row?.snippet).toBe("$149.00 is on its way back to you.");
  });

  it("says a declined request was declined, with the note, and that they can ask again", () => {
    const row = presentNotification(
      refundNotification("refund-request-declined", {
        refundRequestId: 5,
        courseTitle: "Intro to TypeScript",
        purchase: "Individual Purchase",
        amount: "$149.00",
        decisionNote: "Past half way.",
        url: "/settings",
      })
    );

    expect(row).toMatchObject({
      title: "Your Refund Request was declined",
      snippet: "Past half way. You can raise a new Refund Request.",
      context: "Intro to TypeScript · Individual Purchase",
      icon: "refund",
      href: "/settings",
    });
  });
});

describe("presenting an Open Refund Request", () => {
  it("says who asked, for which course, how much and why, and links to the review page", () => {
    const row = presentNotification(
      refundNotification(
        "open-refund-request",
        {
          refundRequestId: 5,
          courseTitle: "Intro to TypeScript",
          amount: "$149.00",
          reason: "It was not what I expected.",
          url: "/admin/refunds",
        },
        { name: "Test User", avatarUrl: "https://avatars.example/t.png" }
      )
    );

    expect(row).toMatchObject({
      title: "Test User asked for a $149.00 refund",
      snippet: "It was not what I expected.",
      context: "Intro to TypeScript",
      icon: "refund",
      avatar: {
        type: "actor",
        name: "Test User",
        avatarUrl: "https://avatars.example/t.png",
      },
      href: "/admin/refunds",
    });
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

describe("linking a Notification", () => {
  // The trigger data carries the link target, so the row goes wherever the
  // Notification says rather than rebuilding the link itself.
  it.each([
    ["discussion-reply", discussionReply],
    ["discussion-question", discussionQuestion],
    ["seat-claimed", seatClaimed],
    ["new-enrollment", newEnrollment],
  ])("a %s row links to the url it carries", (_kind, make) => {
    const notification = make();
    const row = presentNotification({
      ...notification,
      data: { ...notification.data, url: "/somewhere/specific" },
    });

    expect(row?.href).toBe("/somewhere/specific");
  });

  it("an Open Refund Request row links to the url it carries", () => {
    const row = presentNotification(
      refundNotification(
        "open-refund-request",
        {
          refundRequestId: 5,
          courseTitle: "Intro to TypeScript",
          amount: "$149.00",
          reason: "It was not what I expected.",
          url: "/admin/refunds?status=open",
        },
        { name: "Test User", avatarUrl: null }
      )
    );

    expect(row?.href).toBe("/admin/refunds?status=open");
  });
});
