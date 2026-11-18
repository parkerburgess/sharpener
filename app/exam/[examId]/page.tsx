"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import ExamQuestion from "@/components/ExamQuestion";
import type { AnswerRequestDto, AnswerResultDto, ExamQuestionDto, SkipRequestDto } from "@/dto";
import { errorMessage, fetchJson, isAbortError, jsonBody } from "@/lib/fetch-json";
import { isOpenQuestion } from "@/lib/question-outcome";

type ExamState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; questions: ExamQuestionDto[] };

export default function ExamPage() {
  const { examId } = useParams<{ examId: string }>();
  const router = useRouter();
  const [examState, setExamState] = useState<ExamState>({ status: "loading" });
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    // Resumes at the first question with no answer and no skip, so a
    // refresh never offers a finished question again.
    async function loadExam() {
      try {
        const questions = await fetchJson<ExamQuestionDto[]>(
          `/api/exam/${examId}/questions`,
          { signal: controller.signal }
        );
        const firstOpenIndex = questions.findIndex(isOpenQuestion);
        if (firstOpenIndex === -1) {
          router.replace(`/exam/${examId}/results`);
          return;
        }
        setCurrentIndex(firstOpenIndex);
        setExamState({ status: "ready", questions });
      } catch (err) {
        if (isAbortError(err)) return;
        setExamState({
          status: "error",
          message: errorMessage(err, "The exam couldn't be loaded."),
        });
      }
    }

    void loadExam();
    return () => controller.abort();
  }, [examId, router]);

  async function handleAnswer(
    resultId: number,
    answer: AnswerRequestDto
  ): Promise<AnswerResultDto> {
    return await fetchJson<AnswerResultDto>(`/api/result/${resultId}`, jsonBody("PATCH", answer));
  }

  function advance(questionCount: number) {
    if (currentIndex >= questionCount - 1) {
      router.push(`/exam/${examId}/results`);
    } else {
      setCurrentIndex((index) => index + 1);
    }
  }

  // #region Tailwind utility consts
  const statusMainCls = "flex-1 min-h-0 bg-surface grid place-items-center p-6";
  const loadingTextCls = "text-neutral-400";
  const errorTextCls = "text-danger-600";
  const mainCls = "flex-1 min-h-0 overflow-y-auto bg-surface p-6";
  const questionCardCls = "max-w-2xl mx-auto bg-card rounded-xl shadow p-8";
  // #endregion

  if (examState.status === "loading") {
    return (
      <main className={statusMainCls}>
        <p className={loadingTextCls}>Loading exam...</p>
      </main>
    );
  }

  if (examState.status === "error") {
    return (
      <main className={statusMainCls}>
        <p className={errorTextCls}>{examState.message}</p>
      </main>
    );
  }

  const { questions } = examState;
  const current = questions[currentIndex];

  async function handleSkip(resultId: number) {
    const skipRequest: SkipRequestDto = { kind: "skip" };
    await fetchJson(`/api/result/${resultId}`, jsonBody("PATCH", skipRequest));
    advance(questions.length);
  }

  function handleNext() {
    advance(questions.length);
  }

  return (
    <main className={mainCls}>
      <div className={questionCardCls}>
        <ExamQuestion
          key={current.resultId}
          question={current}
          questionNumber={currentIndex + 1}
          totalCount={questions.length}
          isLast={currentIndex === questions.length - 1}
          onAnswer={handleAnswer}
          onSkip={handleSkip}
          onNext={handleNext}
        />
      </div>
    </main>
  );
}
