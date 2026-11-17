import type { ExamQuestionView } from "@/lib/dal/types";
import { getQuestionOutcome } from "@/lib/question-outcome";
import {
  ExplanationBox,
  OptionRow,
  QuestionText,
  ResultBanner,
} from "@/components/QuestionParts";
import type { OptionState } from "@/components/QuestionParts";

type Props = {
  question: ExamQuestionView;
  questionNumber: number;
  totalCount: number;
  onNext: () => void;
  onBack?: () => void;
};

const OUTCOME_LABELS = {
  correct: "Correct!",
  incorrect: "Incorrect",
  skipped: "Skipped",
  unanswered: "Not answered",
} as const;

/*
 * A finished question, read-only: the given answer, the right one and the
 * explanation. Only the previous/next arrows do anything.
 */
export default function ReviewQuestion({
  question,
  questionNumber,
  totalCount,
  onNext,
  onBack,
}: Props) {
  const outcome = getQuestionOutcome(question);
  // An exam left part-way keeps its open questions' answers hidden.
  const isRevealed = outcome !== "unanswered";
  const isTextAnswered = !question.isMultipleChoice && question.textResponse != null;

  const bannerLabel = isTextAnswered
    ? question.gradedResponse
      ? "Marked correct"
      : "Marked incorrect"
    : OUTCOME_LABELS[outcome];

  function optionStateFor(answerOptionId: number, isCorrect: boolean | null): OptionState {
    if (answerOptionId === question.answerOptionId) {
      return isCorrect ? "correct" : "incorrect";
    }
    return isCorrect && outcome !== "correct" ? "missedCorrect" : "default";
  }

  // #region Tailwind utility consts
  const wrapperCls = "grid gap-6";
  const navRowCls = "grid grid-cols-[auto_1fr_auto] items-center";
  const arrowBtnCls =
    "w-9 h-9 rounded-full border border-neutral-300 grid place-items-center " +
    "text-neutral-500 hover:bg-neutral-100 cursor-pointer transition " +
    "disabled:opacity-30 disabled:cursor-not-allowed";
  const pageCountCls = "text-sm text-neutral-500 text-center";
  const optionsListCls = "grid gap-2";
  const textAreaCls =
    "w-full border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 " +
    "resize-none bg-neutral-50 placeholder-neutral-500";
  // #endregion

  return (
    <div className={wrapperCls}>
      <div className={navRowCls}>
        <button
          type="button"
          onClick={onBack}
          disabled={!onBack}
          aria-label="Previous question"
          className={arrowBtnCls}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <p className={pageCountCls}>
          Question {questionNumber} of {totalCount}
        </p>
        <button type="button" onClick={onNext} aria-label="Next question" className={arrowBtnCls}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <QuestionText text={question.text} />

      {question.isMultipleChoice ? (
        <div className={optionsListCls}>
          {question.displayOptions.map((option) => (
            <OptionRow
              key={option.answerOptionId}
              option={option}
              state={optionStateFor(option.answerOptionId, option.isCorrect)}
              disabled
            />
          ))}
        </div>
      ) : (
        isTextAnswered && (
          <textarea
            value={question.textResponse ?? ""}
            readOnly
            rows={4}
            className={textAreaCls}
          />
        )
      )}

      <ResultBanner
        isPositive={outcome === "correct"}
        label={bannerLabel}
        level={question.level}
      />

      {isRevealed && <ExplanationBox explanation={question.explanation} />}
    </div>
  );
}
