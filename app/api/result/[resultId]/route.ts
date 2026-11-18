import { NextResponse } from "next/server";
import {
  dal,
  AlreadyAnsweredError,
  InvalidAnswerError,
  NotFoundError,
} from "@/lib/dal";
import type { AnswerInput } from "@/lib/dal";
import { getUserId } from "@parkerburgess/wandering-parker-server";
import {
  badRequest,
  conflict,
  notFound,
  serverError,
  unprocessable,
} from "@/lib/api-response";
import { parseAnswerInput, parsePositiveInt, readJsonBody } from "@/lib/request-parsing";
import { toAnswerResultDto } from "@/lib/hydrate/questions";
import type { AnswerResultDto, SkipResultDto } from "@/dto";

/*
 * Answers or skips one question. Body is one of:
 *   { kind: "multipleChoice", answerOptionId }
 *   { kind: "text", textResponse, gradedResponse }
 *   { kind: "skip" }
 * An answer or skip is final: a second one gets 409.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ resultId: string }> }
) {
  const resultId = parsePositiveInt((await params).resultId);
  if (resultId === null) return badRequest("Invalid question id");

  const answer = parseAnswerInput(await readJsonBody(request));
  if (!answer) return badRequest("Invalid answer");

  try {
    const userId = await getUserId();
    return await applyAnswer(userId, resultId, answer);
  } catch (err) {
    if (err instanceof NotFoundError) return notFound(err.message);
    if (err instanceof AlreadyAnsweredError) return conflict(err.message);
    if (err instanceof InvalidAnswerError) return unprocessable(err.message);
    console.error("[API] PATCH result failed", err);
    return serverError("Failed to save the answer");
  }
}

async function applyAnswer(userId: string, resultId: number, answer: AnswerInput) {
  if (answer.kind === "skip") {
    await dal.skipQuestion(userId, resultId);
    return NextResponse.json<SkipResultDto>({ skipped: true });
  }
  const result = await dal.answerQuestion(userId, resultId, answer);
  return NextResponse.json<AnswerResultDto>(toAnswerResultDto(result));
}
