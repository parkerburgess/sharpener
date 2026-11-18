export type LookupItem = { id: number; displayText: string };

export type Lookups = {
  levels: LookupItem[];
  topics: LookupItem[];
  questionTypes: LookupItem[];
};

export type CreateExamInput = {
  title: string;
  questionCount: number;
  levelIds: number[];
  topicIds: number[];
  questionTypeIds: number[];
};

/*
 * isCorrect is null until the question is answered or skipped, so an open
 * question never tells the browser which option is right.
 */
export type DisplayOption = {
  answerOptionId: number;
  displayKey: string;
  text: string;
  isCorrect: boolean | null;
};

export type ExamQuestionView = {
  resultId: number;
  sortOrder: number;
  questionId: number;
  level: string;
  text: string;
  explanation: string;
  // Empty for short-answer questions.
  displayOptions: DisplayOption[];
  answerOptionId: number | null;
  textResponse: string | null;
  gradedResponse: boolean | null;
  isSkipped: boolean;
};

export type AnswerSubmission =
  | { kind: "multipleChoice"; answerOptionId: number }
  | { kind: "text"; textResponse: string; gradedResponse: boolean };

// What PATCH /api/result/[resultId] accepts: an answer, or a skip.
export type AnswerInput = AnswerSubmission | { kind: "skip" };

/*
 * What the server says after grading an answer. correctAnswerOptionId is
 * null for text answers, which have no options.
 */
export type AnswerResult = {
  isCorrect: boolean;
  correctAnswerOptionId: number | null;
};

export type LevelBreakdown = {
  level: string;
  correct: number;
  total: number;
};

export type ExamSummary = {
  examId: number;
  title: string;
  dateTaken: Date;
  topics: string[];
  correctCount: number;
  totalCount: number;
  // One entry per level in the lookup table, in LevelId order. Levels the
  // exam didn't cover have total 0.
  levelBreakdown: LevelBreakdown[];
};

// The Exam Results filters. Skills Rating applies the same ones so both
// panels describe the same exams.
export type ExamFilters = {
  days?: number;
  topicId?: number;
};

export type TopicRating = {
  topicId: number;
  displayText: string;
  averageScore: number; // 0-100, unrounded
  examCount: number;
};

export type ImportAnswerOption = { text: string; isCorrectAnswer: boolean };

export type ImportQuestion = {
  topic: string;
  level: string;
  questionType: string;
  text: string;
  explanation: string;
  answerOptions: ImportAnswerOption[];
};

/*
 * Question totals for one topic, broken down two independent ways. Each
 * breakdown sums to totalCount on its own. The maps are keyed by LevelId /
 * QuestionTypeId; a missing key means zero.
 */
export type TopicQuestionCounts = {
  topicId: number;
  displayText: string;
  totalCount: number;
  countsByLevelId: Record<number, number>;
  countsByQuestionTypeId: Record<number, number>;
};

// The DAL only reads/writes the data source and casts rows to domain types.
// Display ordering and display math belong to the consumer. Ordering that
// is part of the data (an exam's question and option order) stays here.
export interface IDataAccess {
  getLookups(): Promise<Lookups>;
  createExam(userId: string, input: CreateExamInput): Promise<number>;
  getExamQuestions(userId: string, examId: number): Promise<ExamQuestionView[]>;
  answerQuestion(
    userId: string,
    resultId: number,
    answer: AnswerSubmission
  ): Promise<AnswerResult>;
  skipQuestion(userId: string, resultId: number): Promise<void>;
  getExams(userId: string, filters: ExamFilters): Promise<ExamSummary[]>;
  getExam(userId: string, examId: number): Promise<ExamSummary | null>;
  getSkillRatings(userId: string, filters: ExamFilters): Promise<TopicRating[]>;
  importQuestions(questions: ImportQuestion[]): Promise<void>;
  getQuestionCountsByTopic(): Promise<TopicQuestionCounts[]>;
}
