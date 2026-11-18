import type { AnswerResult, DisplayOption, ExamQuestionView } from "@/lib/dal/types";
import type { AnswerOptionDto, AnswerResultDto, ExamQuestionDto } from "@/dto";

function toAnswerOptionDto(option: DisplayOption): AnswerOptionDto {
  return {
    answerOptionId: option.answerOptionId,
    displayKey: option.displayKey,
    text: option.text,
    // The DAL already nulls this out for open questions.
    isCorrect: option.isCorrect,
  };
}

export function toExamQuestionDto(question: ExamQuestionView): ExamQuestionDto {
  return {
    resultId: question.resultId,
    sortOrder: question.sortOrder,
    questionId: question.questionId,
    level: question.level,
    text: question.text,
    explanation: question.explanation,
    isMultipleChoice: question.displayOptions.length > 0,
    displayOptions: question.displayOptions.map(toAnswerOptionDto),
    answerOptionId: question.answerOptionId,
    textResponse: question.textResponse,
    gradedResponse: question.gradedResponse,
    isSkipped: question.isSkipped,
  };
}

export function toAnswerResultDto(result: AnswerResult): AnswerResultDto {
  return {
    isCorrect: result.isCorrect,
    correctAnswerOptionId: result.correctAnswerOptionId,
  };
}
