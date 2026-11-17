import { sqlDataAccess } from "@/lib/dal/sql";
import type { IDataAccess } from "@/lib/dal/types";

export const dal: IDataAccess = sqlDataAccess;
export type {
  LookupItem,
  Lookups,
  CreateExamInput,
  DisplayOption,
  ExamQuestionView,
  AnswerInput,
  AnswerSubmission,
  AnswerResult,
  ExamSummary,
  ExamFilters,
  TopicRating,
  ImportQuestion,
  ImportAnswerOption,
  TopicQuestionCounts,
  IDataAccess,
} from "@/lib/dal/types";
export {
  NotFoundError,
  AlreadyAnsweredError,
  InvalidAnswerError,
  NoQuestionsMatchedError,
  ImportValidationError,
} from "@/lib/dal/errors";
