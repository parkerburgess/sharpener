import type { DisplayOption } from "@/lib/dal/types";

/*
 * Display pieces shared by ExamQuestion and ReviewQuestion, so both modes
 * look the same without one component juggling both.
 */

export type OptionState = "default" | "correct" | "incorrect" | "missedCorrect";

export function QuestionText({ text }: { text: string }) {
  // #region Tailwind utility consts
  const questionTextCls = "text-lg font-medium text-neutral-800 whitespace-pre-wrap";
  // #endregion

  return <p className={questionTextCls}>{text}</p>;
}

export function OptionRow({
  option,
  state,
  disabled,
  onSelect,
}: {
  option: DisplayOption;
  state: OptionState;
  disabled: boolean;
  onSelect?: (answerOptionId: number) => void;
}) {
  function handleClick() {
    onSelect?.(option.answerOptionId);
  }

  // #region Tailwind utility consts
  const optionBaseCls =
    "grid grid-cols-[1.25rem_1fr] items-start gap-3 p-3 rounded-lg border text-sm " +
    "text-left cursor-pointer disabled:cursor-not-allowed select-text";
  const stateClsByState: Record<OptionState, string> = {
    default: "border-neutral-200 bg-card",
    correct: "border-success-400 bg-success-50",
    incorrect: "border-danger-400 bg-danger-50",
    missedCorrect: "border-warning-300 bg-warning-100",
  };
  const optionCls = `${optionBaseCls} ${stateClsByState[state]}`;
  const optionKeyCls = "font-bold text-neutral-500";
  const optionTextCls = "text-neutral-800";
  // #endregion

  return (
    <button type="button" disabled={disabled} onClick={handleClick} className={optionCls}>
      <span className={optionKeyCls}>{option.displayKey}.</span>
      <span className={optionTextCls}>{option.text}</span>
    </button>
  );
}

export function ResultBanner({
  isPositive,
  label,
  level,
}: {
  isPositive: boolean;
  label: string;
  level: string;
}) {
  // #region Tailwind utility consts
  const bannerBaseCls =
    "rounded-lg p-3 text-sm font-medium grid grid-cols-[1fr_auto] items-center";
  const bannerToneCls = isPositive
    ? "bg-success-100 text-success-800"
    : "bg-danger-100 text-danger-800";
  const bannerCls = `${bannerBaseCls} ${bannerToneCls}`;
  const levelCls = "text-xs font-normal opacity-70";
  // #endregion

  return (
    <div className={bannerCls}>
      <span>{label}</span>
      <span className={levelCls}>{level}</span>
    </div>
  );
}

export function ExplanationBox({ explanation }: { explanation: string }) {
  // #region Tailwind utility consts
  const explanationBoxCls =
    "bg-primary-50 border border-primary-100 rounded-lg p-4 text-sm text-neutral-700";
  const explanationTitleCls = "font-semibold text-primary-800 mb-1";
  const explanationBodyCls = "whitespace-pre-wrap";
  // #endregion

  return (
    <div className={explanationBoxCls}>
      <p className={explanationTitleCls}>Explanation</p>
      <p className={explanationBodyCls}>{explanation}</p>
    </div>
  );
}
