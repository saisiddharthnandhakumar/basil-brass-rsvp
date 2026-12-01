import { describe, expect, it } from "vitest";
import { decide, fallbackClassify } from "@/lib/classify";
import { cleanReplyText } from "@/lib/text";

const fb = (t: string, prev: string[] = []) => decide(fallbackClassify(t, { previousReplies: prev }));

describe("fallback classifier + decide", () => {
  it("plain yes", () => expect(fb("Yes, count me in!")).toMatchObject({ kind: "attending", plusOnes: 0 }));
  it("bringing wife", () => expect(fb("Will be there, will bring my wife")).toMatchObject({ kind: "attending", plusOnes: 1 }));
  it("+2", () => expect(fb("Coming +2")).toMatchObject({ kind: "attending", plusOnes: 2 }));
  it("no", () => expect(fb("Sorry, I can't make it")).toMatchObject({ kind: "declined" }));
  it("maybe", () => expect(fb("maybe, let me check")).toMatchObject({ kind: "unclear", reason: "attendance" }));
  it("yes but unknown plus-ones", () => expect(fb("Yes, I'll come with family")).toMatchObject({ kind: "unclear", reason: "plus_ones" }));
  it("opt-out without yes is declined + optOut", () => expect(fb("Please stop emailing me")).toEqual({ kind: "declined", optOut: true }));
  it("yes + opt-out stays attending", () => expect(fb("Yes I'll come. Stop sending reminders please")).toMatchObject({ kind: "attending", optOut: true }));
  it("dietary only is unclear", () => expect(fb("I am vegetarian")).toMatchObject({ kind: "unclear" }));
  it("clarification answer uses earlier context", () => {
    expect(fb("Yes, just me", ["maybe, let me check"])).toMatchObject({ kind: "attending", plusOnes: 0 });
  });
  it("picks up dietary", () => {
    const p = fallbackClassify("Yes! Bringing my husband, I'm vegan");
    expect(p.dietary).toEqual([{ label: "Vegan", count: 1 }]);
    expect(p.plusOnes).toBe(1);
  });
});

describe("cleanReplyText", () => {
  it("strips quoted history and signatures", () => {
    const raw = "Yes, coming with my wife.\n\nThanks,\nNeha\n\nOn Mon, 1 Dec 2026 at 10:00, Basil & Brass <x@gmail.com> wrote:\n> Are you coming?\n> Reply here";
    expect(cleanReplyText(raw)).toBe("Yes, coming with my wife.\n\nThanks,\nNeha");
  });
  it("strips Outlook-style original message", () => {
    expect(cleanReplyText("No thanks\n-----Original Message-----\nFrom: x")).toBe("No thanks");
  });
  it("strips sent-from-phone footers and -- signatures", () => {
    expect(cleanReplyText("yes\n\nSent from my iPhone")).toBe("yes");
    expect(cleanReplyText("yes\n-- \nNeha Joshi\nCEO")).toBe("yes");
  });
});
