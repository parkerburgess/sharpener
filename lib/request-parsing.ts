import type { AnswerInput, CreateExamInput } from "@/lib/dal";

/*
 * Helpers that turn untrusted request input (JSON bodies, route params) into
 * typed values. Each returns null when the input doesn't fit, and the route
 * answers with a 400.
 *
 * The bodies arrive in the request DTO shapes (CreateExamRequestDto,
 * AnswerRequestDto, SkipRequestDto in @/dto); these map them to the DAL's
 * input types.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isPositiveIntArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.every(isPositiveInt);
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return (await request.json()) as unknown;
  } catch {
    return null;
  }
}

// Route params and query strings: digits only, so "12abc" and "1.5" fail.
export function parsePositiveInt(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return parsed > 0 ? parsed : null;
}

export function parseCreateExamInput(body: unknown): CreateExamInput | null {
  if (!isRecord(body)) return null;

  const { title, questionCount, levelIds, topicIds, questionTypeIds } = body;
  if (typeof title !== "string" || !title.trim()) return null;
  if (!isPositiveInt(questionCount)) return null;
  if (!isPositiveIntArray(levelIds)) return null;
  if (!isPositiveIntArray(topicIds)) return null;
  if (!isPositiveIntArray(questionTypeIds)) return null;

  // Duplicates would break the junction tables' unique constraints.
  return {
    title: title.trim(),
    questionCount,
    levelIds: [...new Set(levelIds)],
    topicIds: [...new Set(topicIds)],
    questionTypeIds: [...new Set(questionTypeIds)],
  };
}

export function parseAnswerInput(body: unknown): AnswerInput | null {
  if (!isRecord(body)) return null;

  if (body.kind === "skip") {
    return { kind: "skip" };
  }
  if (body.kind === "multipleChoice" && isPositiveInt(body.answerOptionId)) {
    return { kind: "multipleChoice", answerOptionId: body.answerOptionId };
  }
  if (
    body.kind === "text" &&
    typeof body.textResponse === "string" &&
    body.textResponse.trim() !== "" &&
    typeof body.gradedResponse === "boolean"
  ) {
    return {
      kind: "text",
      textResponse: body.textResponse.trim(),
      gradedResponse: body.gradedResponse,
    };
  }
  return null;
}
