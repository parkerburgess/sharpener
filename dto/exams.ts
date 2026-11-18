export interface LevelBreakdownDto {
  level: string;
  correct: number;
  total: number;
}

/*
 * GET /api/exams (a list, in no particular order) and GET /api/exams/[id].
 * dateTaken stays an ISO string; the browser formats it in the viewer's
 * own timezone.
 */
export interface ExamResultCardDto {
  examId: number;
  title: string;
  dateTaken: string; // ISO 8601
  correctCount: number;
  totalCount: number;
  percentage: number; // whole number, 0-100
  // One entry per level, in LevelId order. Levels the exam didn't cover
  // have total 0.
  levelBreakdown: LevelBreakdownDto[];
}

// POST /api/exam body.
export interface CreateExamRequestDto {
  title: string;
  questionCount: number;
  levelIds: number[];
  topicIds: number[];
  questionTypeIds: number[];
}

// POST /api/exam response.
export interface CreateExamResponseDto {
  examId: number;
}
