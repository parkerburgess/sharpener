/*
 * isCorrect is null until the question is answered or skipped, so an open
 * question never tells the browser which option is right.
 */
export interface AnswerOptionDto {
  answerOptionId: number;
  displayKey: string;
  text: string;
  isCorrect: boolean | null;
}

/*
 * GET /api/exam/[id]/questions, in exam order. The exam page needs the
 * answer fields too, to resume at the first open question, so both the
 * exam and review screens share this one shape.
 */
export interface ExamQuestionDto {
  resultId: number;
  sortOrder: number;
  questionId: number;
  level: string;
  text: string;
  explanation: string;
  isMultipleChoice: boolean;
  displayOptions: AnswerOptionDto[];
  answerOptionId: number | null;
  textResponse: string | null;
  gradedResponse: boolean | null;
  isSkipped: boolean;
}

// The parts of a question each component reads.
export type ExamQuestionCardDto = Pick<
  ExamQuestionDto,
  "resultId" | "level" | "text" | "explanation" | "isMultipleChoice" | "displayOptions"
>;

export type ReviewQuestionDto = Pick<
  ExamQuestionDto,
  | "level"
  | "text"
  | "explanation"
  | "isMultipleChoice"
  | "displayOptions"
  | "answerOptionId"
  | "textResponse"
  | "gradedResponse"
  | "isSkipped"
>;

// PATCH /api/result/[id] body for an answer.
export type AnswerRequestDto =
  | { kind: "multipleChoice"; answerOptionId: number }
  | { kind: "text"; textResponse: string; gradedResponse: boolean };

// PATCH /api/result/[id] body for a skip.
export interface SkipRequestDto {
  kind: "skip";
}

/*
 * PATCH /api/result/[id] response to an answer. correctAnswerOptionId is
 * null for text answers, which have no options.
 */
export interface AnswerResultDto {
  isCorrect: boolean;
  correctAnswerOptionId: number | null;
}

// PATCH /api/result/[id] response to a skip.
export interface SkipResultDto {
  skipped: true;
}
