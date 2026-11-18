import type { ReviewQuestionDto } from "@/dto";

type AnsweredState = Pick<
  ReviewQuestionDto,
  "displayOptions" | "answerOptionId" | "textResponse" | "gradedResponse" | "isSkipped"
>;

/*
 * Where one exam question stands. "unanswered" is a question the exam never
 * reached (left part-way); like "skipped" it counts as missed.
 */
export type QuestionOutcome = "correct" | "incorrect" | "skipped" | "unanswered";

// Still waiting for an answer or a skip; the exam resumes at the first one.
export function isOpenQuestion(question: AnsweredState): boolean {
  return (
    question.answerOptionId == null &&
    question.textResponse == null &&
    !question.isSkipped
  );
}

export function getQuestionOutcome(question: AnsweredState): QuestionOutcome {
  if (question.isSkipped) return "skipped";
  if (question.textResponse != null) {
    return question.gradedResponse ? "correct" : "incorrect";
  }
  if (question.answerOptionId != null) {
    const selected = question.displayOptions.find(
      (option) => option.answerOptionId === question.answerOptionId
    );
    return selected?.isCorrect ? "correct" : "incorrect";
  }
  return "unanswered";
}
