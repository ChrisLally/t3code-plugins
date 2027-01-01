import { expect, it } from "vite-plus/test";
import { RuntimeRequestId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { questionCard } from "./questionCard";
it("requires confirmed pending state and shows submitted values as their question labels", () => {
  const requestId = RuntimeRequestId.make("request");
  const item = {
    requestId,
    questions: [
      {
        id: "q",
        header: "Theme",
        question: "Color?",
        options: [{ label: "Green", description: "Grass", value: "g" }],
      },
    ],
  };
  expect(questionCard(item, undefined)).toEqual([]);
  expect(questionCard(item, { status: "expired" })).toEqual([]);
  expect(questionCard(item, { status: "resolved" })).toEqual([]);
  expect(questionCard(item, { status: "pending" })).toEqual([
    { requestId, text: "Color?", open: true },
  ]);
  expect(
    questionCard(
      { ...item, answeredBy: { threadId: ThreadId.make("agent") } },
      { status: "resolved", answers: { q: "g" } },
    )[0]?.text,
  ).toBe("Agent answer\nColor?\nGreen");
  const answered = [{ requestId, text: "Color?\nGreen", open: false }];
  expect(questionCard(item, { status: "resolved", answers: { q: "g" } })).toEqual(answered);
  expect(
    questionCard(
      { ...item, questionAnswer: { requestId, answers: { q: "g" }, attachmentsByQuestionId: {} } },
      undefined,
    ),
  ).toEqual(answered);
});
