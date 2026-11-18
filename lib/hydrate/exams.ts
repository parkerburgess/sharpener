import type { ExamSummary } from "@/lib/dal/types";
import type { ExamResultCardDto } from "@/dto";

// Hydrators only map and cast. No sorting, filtering, or data access.

function toWholePercent(correct: number, total: number): number {
  return total > 0 ? Math.round((correct / total) * 100) : 0;
}

export function toExamResultCardDto(exam: ExamSummary): ExamResultCardDto {
  return {
    examId: exam.examId,
    title: exam.title,
    dateTaken: exam.dateTaken.toISOString(),
    correctCount: exam.correctCount,
    totalCount: exam.totalCount,
    percentage: toWholePercent(exam.correctCount, exam.totalCount),
    levelBreakdown: exam.levelBreakdown.map((breakdown) => ({
      level: breakdown.level,
      correct: breakdown.correct,
      total: breakdown.total,
    })),
  };
}
