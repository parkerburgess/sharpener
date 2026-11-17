import type { ImportAnswerOption, ImportQuestion } from "@/lib/dal/types";
import { ImportValidationError } from "@/lib/dal/errors";
import { isRecord } from "@/lib/request-parsing";

/*
 * Result_AnswerOption.DisplayKey only allows A–E, so a question can show at
 * most five options. A short-answer question has none.
 */
export const MAX_ANSWER_OPTIONS = 5;
export const MIN_ANSWER_OPTIONS = 2;

// Stops a badly broken file from producing a wall of text.
const MAX_REPORTED_PROBLEMS = 10;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function parseAnswerOption(value: unknown): ImportAnswerOption | null {
  if (!isRecord(value)) return null;
  if (!isNonEmptyString(value.text)) return null;
  if (typeof value.isCorrectAnswer !== "boolean") return null;
  return { text: value.text, isCorrectAnswer: value.isCorrectAnswer };
}

/*
 * Checks one question and returns its problems (empty when it's fine).
 * Zero options means short answer; otherwise 2–5 options with exactly one
 * marked correct.
 */
function findQuestionProblems(value: unknown): string[] {
  if (!isRecord(value)) return ["is not an object."];

  const problems: string[] = [];
  const requiredText = ["topic", "level", "questionType", "text", "explanation"];
  for (const field of requiredText) {
    if (!isNonEmptyString(value[field])) {
      problems.push(`"${field}" must be a non-empty string.`);
    }
  }

  if (!Array.isArray(value.answerOptions)) {
    problems.push(`"answerOptions" must be an array (empty for short answer).`);
    return problems;
  }

  const options = value.answerOptions.map(parseAnswerOption);
  if (options.some((option) => option === null)) {
    problems.push(`every answer option needs a non-empty "text" and a true/false "isCorrectAnswer".`);
    return problems;
  }

  const optionCount = options.length;
  if (optionCount === 0) return problems;

  if (optionCount < MIN_ANSWER_OPTIONS || optionCount > MAX_ANSWER_OPTIONS) {
    problems.push(
      `has ${optionCount} answer options; use ${MIN_ANSWER_OPTIONS}–${MAX_ANSWER_OPTIONS} (or none for short answer).`
    );
  }
  const correctCount = options.filter((option) => option?.isCorrectAnswer).length;
  if (correctCount !== 1) {
    problems.push(`has ${correctCount} correct answers; exactly one is required.`);
  }
  return problems;
}

/*
 * Validates an import payload ({ questions: [...] }) as a whole. Throws
 * ImportValidationError naming every bad question, so nothing is saved
 * unless the entire file is good.
 */
export function parseImportQuestions(body: unknown): ImportQuestion[] {
  if (!isRecord(body) || !Array.isArray(body.questions)) {
    throw new ImportValidationError([`The file needs a "questions" array.`]);
  }
  if (body.questions.length === 0) {
    throw new ImportValidationError([`The "questions" array is empty.`]);
  }

  const problems: string[] = [];
  body.questions.forEach((question: unknown, index: number) => {
    for (const problem of findQuestionProblems(question)) {
      problems.push(`Question ${index + 1} ${problem}`);
    }
  });

  if (problems.length > MAX_REPORTED_PROBLEMS) {
    const hiddenCount = problems.length - MAX_REPORTED_PROBLEMS;
    problems.splice(MAX_REPORTED_PROBLEMS, hiddenCount, `…and ${hiddenCount} more.`);
  }
  if (problems.length > 0) {
    throw new ImportValidationError(problems);
  }

  return body.questions as ImportQuestion[];
}
