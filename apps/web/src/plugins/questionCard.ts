import type {
  OrchestrationV2ThreadProjection,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import { questionAnswerEntries } from "@t3tools/shared/questionAnswers";

type Question = Extract<OrchestrationV2TurnItem, { type: "user_input_request" }>;
type Request = OrchestrationV2ThreadProjection["runtimeRequests"][number];

export function questionCard(
  item: Pick<Question, "requestId" | "questionAnswer" | "questions" | "answeredBy">,
  request: Pick<Request, "status" | "answers"> | undefined,
) {
  const answer =
    item.questionAnswer ??
    (request?.status === "resolved" && request.answers !== undefined
      ? { requestId: item.requestId, answers: request.answers, attachmentsByQuestionId: {} }
      : undefined);
  const open = request?.status === "pending" && !answer;
  if (!open && !answer) return [];
  const body = answer
    ? questionAnswerEntries(answer, item.questions)
        .map((entry) =>
          [
            entry.question,
            entry.noneSelected ? "None selected" : entry.text,
            ...entry.attachments.map((file) => file.name),
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n\n")
    : item.questions.map((q) => q.question).join("\n");
  const text = answer && item.answeredBy ? "Agent answer\n" + body : body;
  return body.trim() ? [{ requestId: item.requestId, text, open }] : [];
}
