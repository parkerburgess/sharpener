"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import ExamResultCard from "@/components/ExamResultCard";
import type { ExamResultCardDto } from "@/dto";
import { errorMessage, fetchJson, isAbortError } from "@/lib/fetch-json";

type ResultsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; exam: ExamResultCardDto };

export default function ExamResultsPage() {
  const { examId } = useParams<{ examId: string }>();
  const [resultsState, setResultsState] = useState<ResultsState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();

    async function loadResults() {
      try {
        const exam = await fetchJson<ExamResultCardDto>(`/api/exams/${examId}`, {
          signal: controller.signal,
        });
        setResultsState({ status: "ready", exam });
      } catch (err) {
        if (isAbortError(err)) return;
        setResultsState({
          status: "error",
          message: errorMessage(err, "Results couldn't be loaded."),
        });
      }
    }

    void loadResults();
    return () => controller.abort();
  }, [examId]);

  // #region Tailwind utility consts
  const pageCls = "flex-1 min-h-0 overflow-y-auto bg-surface p-6 grid place-items-center";
  const cardCls = "max-w-lg w-full bg-card rounded-xl shadow p-6 grid gap-6";
  const titleCls = "text-3xl font-bold text-neutral-800";
  const loadingTextCls = "text-neutral-400";
  const errorTextCls = "text-danger-600";
  const homeLinkCls =
    "text-center bg-primary-fill hover:bg-primary-fill-hover text-primary-foreground " +
    "font-semibold rounded-lg px-4 py-2 transition cursor-pointer";
  // #endregion

  return (
    <main className={pageCls}>
      <div className={cardCls}>
        <h1 className={titleCls}>Exam Complete</h1>

        {resultsState.status === "loading" && (
          <p className={loadingTextCls}>Loading results...</p>
        )}
        {resultsState.status === "error" && (
          <p className={errorTextCls}>{resultsState.message}</p>
        )}
        {resultsState.status === "ready" && <ExamResultCard exam={resultsState.exam} />}

        <Link href="/" className={homeLinkCls}>
          Back to Home
        </Link>
      </div>
    </main>
  );
}
