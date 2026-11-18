"use client";

import { useState } from "react";
import type { AnswerRequestDto, AnswerResultDto, ExamQuestionCardDto } from "@/dto";
import { errorMessage } from "@/lib/fetch-json";
import {
  ExplanationBox,
  OptionRow,
  QuestionText,
  ResultBanner,
} from "@/components/QuestionParts";
import type { OptionState } from "@/components/QuestionParts";

type Props = {
  question: ExamQuestionCardDto;
  questionNumber: number;
  totalCount: number;
  isLast: boolean;
  // Both save to the server and throw on failure; the answer only shows
  // once the server has graded and stored it.
  onAnswer: (resultId: number, answer: AnswerRequestDto) => Promise<AnswerResultDto>;
  onSkip: (resultId: number) => Promise<void>;
  onNext: () => void;
};

/*
 * One open exam question. An answer or skip is final, so nothing here lets
 * it change once the server accepts it.
 */
export default function ExamQuestion({
  question,
  questionNumber,
  totalCount,
  isLast,
  onAnswer,
  onSkip,
  onNext,
}: Props) {
  const [selectedOptionId, setSelectedOptionId] = useState<number | null>(null);
  const [result, setResult] = useState<AnswerResultDto | null>(null);
  const [textInput, setTextInput] = useState("");
  const [awaitingSelfGrade, setAwaitingSelfGrade] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitAnswer(answer: AnswerRequestDto) {
    setSaving(true);
    setError(null);
    try {
      setResult(await onAnswer(question.resultId, answer));
    } catch (err) {
      setSelectedOptionId(null);
      setError(errorMessage(err, "Your answer couldn't be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleOptionSelect(answerOptionId: number) {
    if (result || saving) return;
    setSelectedOptionId(answerOptionId);
    await submitAnswer({ kind: "multipleChoice", answerOptionId });
  }

  function handleTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setTextInput(e.target.value);
  }

  function handleTextSubmit() {
    if (textInput.trim()) setAwaitingSelfGrade(true);
  }

  async function handleSelfGrade(gradedResponse: boolean) {
    await submitAnswer({ kind: "text", textResponse: textInput.trim(), gradedResponse });
  }

  function handleGradedCorrect() {
    void handleSelfGrade(true);
  }

  function handleGradedIncorrect() {
    void handleSelfGrade(false);
  }

  async function handleSkip() {
    setSaving(true);
    setError(null);
    try {
      await onSkip(question.resultId);
    } catch (err) {
      setError(errorMessage(err, "The skip couldn't be saved. Try again."));
      setSaving(false);
    }
  }

  function optionStateFor(answerOptionId: number): OptionState {
    if (!result) return "default";
    if (answerOptionId === selectedOptionId) {
      return result.isCorrect ? "correct" : "incorrect";
    }
    if (!result.isCorrect && answerOptionId === result.correctAnswerOptionId) {
      return "missedCorrect";
    }
    return "default";
  }

  const isDone = result !== null;

  // #region Tailwind utility consts
  const wrapperCls = "grid gap-6";
  const countCls = "text-sm text-neutral-500 mb-2";
  const optionsListCls = "grid gap-2";
  const textAreaWrapperCls = "grid gap-2";
  const textAreaCls =
    "w-full border border-neutral-200 rounded-lg px-3 py-2 text-sm text-neutral-800 resize-none " +
    "focus:outline-none focus:ring-2 focus:ring-primary-400 disabled:bg-neutral-50 " +
    "placeholder-neutral-500";
  const textSubmitBtnCls =
    "justify-self-start bg-primary-fill hover:bg-primary-fill-hover disabled:opacity-50 " +
    "disabled:cursor-not-allowed cursor-pointer text-primary-foreground text-sm font-semibold " +
    "rounded-lg px-4 py-2 transition";
  const selfGradeWrapperCls = "grid gap-2";
  const selfGradeQuestionCls = "text-sm font-medium text-neutral-700";
  const selfGradeBtnsRowCls = "grid grid-flow-col auto-cols-max gap-2";
  const correctGradeBtnCls =
    "bg-success-fill hover:bg-success-fill-hover disabled:opacity-50 " +
    "disabled:cursor-not-allowed cursor-pointer text-success-foreground text-sm font-semibold " +
    "rounded-lg px-4 py-2 transition";
  const incorrectGradeBtnCls =
    "bg-danger-fill hover:bg-danger-fill-hover disabled:opacity-50 " +
    "disabled:cursor-not-allowed cursor-pointer text-danger-foreground text-sm font-semibold " +
    "rounded-lg px-4 py-2 transition";
  const errorTextCls = "text-sm text-danger-600";
  const actionsRowCls = "grid grid-flow-col auto-cols-max gap-3 justify-end";
  const skipBtnCls =
    "text-sm text-neutral-500 hover:text-neutral-700 border border-neutral-300 " +
    "rounded-lg px-4 py-2 cursor-pointer transition " +
    "disabled:opacity-50 disabled:cursor-not-allowed";
  const nextBtnCls =
    "bg-primary-fill hover:bg-primary-fill-hover text-primary-foreground text-sm font-semibold " +
    "rounded-lg px-4 py-2 cursor-pointer transition";
  // #endregion

  return (
    <div className={wrapperCls}>
      <div>
        <p className={countCls}>
          Question {questionNumber} of {totalCount}
        </p>
        <QuestionText text={question.text} />
      </div>

      {question.isMultipleChoice ? (
        <div className={optionsListCls}>
          {question.displayOptions.map((option) => (
            <OptionRow
              key={option.answerOptionId}
              option={option}
              state={optionStateFor(option.answerOptionId)}
              disabled={isDone || saving}
              onSelect={handleOptionSelect}
            />
          ))}
        </div>
      ) : (
        <div className={textAreaWrapperCls}>
          <textarea
            value={textInput}
            onChange={handleTextChange}
            disabled={awaitingSelfGrade || isDone}
            rows={4}
            className={textAreaCls}
            placeholder="Type your answer here..."
          />
          {!isDone && !awaitingSelfGrade && (
            <button
              type="button"
              onClick={handleTextSubmit}
              disabled={!textInput.trim() || saving}
              className={textSubmitBtnCls}
            >
              Submit
            </button>
          )}
          {!isDone && awaitingSelfGrade && (
            <div className={selfGradeWrapperCls}>
              <p className={selfGradeQuestionCls}>Did you get it right?</p>
              <div className={selfGradeBtnsRowCls}>
                <button
                  type="button"
                  onClick={handleGradedCorrect}
                  disabled={saving}
                  className={correctGradeBtnCls}
                >
                  I got it right
                </button>
                <button
                  type="button"
                  onClick={handleGradedIncorrect}
                  disabled={saving}
                  className={incorrectGradeBtnCls}
                >
                  I got it wrong
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className={errorTextCls}>{error}</p>}

      {result && (
        <>
          <ResultBanner
            isPositive={result.isCorrect}
            label={result.isCorrect ? "Correct!" : "Incorrect"}
            level={question.level}
          />
          <ExplanationBox explanation={question.explanation} />
        </>
      )}

      <div className={actionsRowCls}>
        {!isDone && !awaitingSelfGrade && (
          <button type="button" onClick={handleSkip} disabled={saving} className={skipBtnCls}>
            Skip
          </button>
        )}
        {isDone && (
          <button type="button" onClick={onNext} className={nextBtnCls}>
            {isLast ? "See Results" : "Next"}
          </button>
        )}
      </div>
    </div>
  );
}
