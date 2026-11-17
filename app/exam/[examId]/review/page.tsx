"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import ReviewQuestion from "@/components/ReviewQuestion";
import type { ExamQuestionView, ExamSummary } from "@/lib/dal/types";
import { errorMessage, fetchJson, isAbortError } from "@/lib/fetch-json";
import { getQuestionOutcome } from "@/lib/question-outcome";

type ReviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; questions: ExamQuestionView[]; title: string };

// Skipped and never-reached questions count as missed, same as wrong ones.
function isMissed(question: ExamQuestionView): boolean {
  return getQuestionOutcome(question) !== "correct";
}

export default function ReviewPage() {
  const { examId } = useParams<{ examId: string }>();
  const router = useRouter();
  const [reviewState, setReviewState] = useState<ReviewState>({ status: "loading" });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [missedOnly, setMissedOnly] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReview() {
      try {
        const [questions, exam] = await Promise.all([
          fetchJson<ExamQuestionView[]>(`/api/exam/${examId}/questions`, {
            signal: controller.signal,
          }),
          fetchJson<ExamSummary>(`/api/exams/${examId}`, { signal: controller.signal }),
        ]);
        setReviewState({ status: "ready", questions, title: exam.title });
      } catch (err) {
        if (isAbortError(err)) return;
        setReviewState({
          status: "error",
          message: errorMessage(err, "The review couldn't be loaded."),
        });
      }
    }

    void loadReview();
    return () => controller.abort();
  }, [examId]);

  const questions = reviewState.status === "ready" ? reviewState.questions : [];
  const filtered = missedOnly ? questions.filter(isMissed) : questions;

  function handleNext() {
    if (currentIndex >= filtered.length - 1) {
      setDone(true);
    } else {
      setCurrentIndex((index) => index + 1);
    }
  }

  function handleBack() {
    setCurrentIndex((index) => Math.max(0, index - 1));
  }

  function handleMissedOnlyChange(e: React.ChangeEvent<HTMLInputElement>) {
    setMissedOnly(e.target.checked);
    setCurrentIndex(0);
    setDone(false);
  }

  function handleEndReview() {
    router.push("/");
  }

  // #region Tailwind utility consts
  const statusMainCls = "flex-1 min-h-0 bg-surface grid place-items-center p-6";
  const loadingTextCls = "text-neutral-400";
  const errorTextCls = "text-danger-600";
  const completionCardCls =
    "bg-card rounded-xl shadow p-8 grid gap-4 max-w-sm w-full text-center";
  const completionMessageCls = "text-neutral-700 font-medium";
  const homeLinkCls =
    "bg-primary-fill hover:bg-primary-fill-hover text-primary-foreground font-semibold " +
    "rounded-lg px-4 py-2 transition cursor-pointer";
  const mainCls = "flex-1 min-h-0 overflow-y-auto bg-surface p-6";
  const contentWrapperCls = "max-w-2xl mx-auto grid gap-4";
  const reviewBannerCls =
    "bg-warning-100 border border-warning-300 text-warning-800 " +
    "rounded-lg px-4 py-2 text-sm font-semibold grid grid-cols-[1fr_auto] items-center gap-4";
  const bannerTitleColCls = "grid gap-0.5";
  const bannerTitleSubCls = "font-normal text-warning-700 text-xs";
  const bannerControlsCls = "grid grid-flow-col auto-cols-max items-center gap-4 font-normal";
  const missedOnlyLabelCls = "grid grid-flow-col auto-cols-max items-center gap-2 cursor-pointer";
  const missedOnlyTextCls = "text-warning-800";
  const endReviewBtnCls =
    "text-sm font-semibold text-warning-700 hover:text-warning-900 " +
    "transition cursor-pointer";
  const questionCardCls = "bg-card rounded-xl shadow p-8";
  // #endregion

  if (reviewState.status === "loading") {
    return (
      <main className={statusMainCls}>
        <p className={loadingTextCls}>Loading review...</p>
      </main>
    );
  }

  if (reviewState.status === "error") {
    return (
      <main className={statusMainCls}>
        <p className={errorTextCls}>{reviewState.message}</p>
      </main>
    );
  }

  const current = filtered[currentIndex];
  const isFinished = done || !current;

  return (
    <main className={isFinished ? statusMainCls : mainCls}>
      {isFinished ? (
        <div className={completionCardCls}>
          <p className={completionMessageCls}>
            {filtered.length === 0 ? "No questions match the filter." : "Review complete!"}
          </p>
          <Link href="/" className={homeLinkCls}>
            Back to Home
          </Link>
        </div>
      ) : (
        <div className={contentWrapperCls}>
          <div className={reviewBannerCls}>
            <div className={bannerTitleColCls}>
              <span>REVIEW MODE</span>
              {reviewState.title && (
                <span className={bannerTitleSubCls}>{reviewState.title}</span>
              )}
            </div>
            <div className={bannerControlsCls}>
              <label className={missedOnlyLabelCls}>
                <input
                  type="checkbox"
                  checked={missedOnly}
                  onChange={handleMissedOnlyChange}
                />
                <span className={missedOnlyTextCls}>Show missed only</span>
              </label>
              <button type="button" onClick={handleEndReview} className={endReviewBtnCls}>
                End Review
              </button>
            </div>
          </div>

          <div className={questionCardCls}>
            <ReviewQuestion
              key={current.resultId}
              question={current}
              questionNumber={currentIndex + 1}
              totalCount={filtered.length}
              onNext={handleNext}
              onBack={currentIndex > 0 ? handleBack : undefined}
            />
          </div>
        </div>
      )}
    </main>
  );
}
