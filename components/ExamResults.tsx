"use client";

import { useEffect, useState } from "react";
import type { ExamResultCardDto, LookupOptionDto, LookupsDto } from "@/dto";
import { examFiltersQuery } from "@/lib/exam-filters";
import type { ExamFilterSelection } from "@/lib/exam-filters";
import { errorMessage, fetchJson, isAbortError } from "@/lib/fetch-json";
import ExamResultCard from "@/components/ExamResultCard";
import { SlowRequestNotice, useSlowRequestNotice } from "@parkerburgess/wandering-parker-ui";

const DATE_OPTIONS = [
  { label: "Last 7 days", value: "7" },
  { label: "Last 30 days", value: "30" },
  { label: "Last 90 days", value: "90" },
  { label: "All time", value: "" },
];

// dateTaken is ISO 8601 UTC, so string order is date order.
function newestFirst(a: ExamResultCardDto, b: ExamResultCardDto): number {
  return b.dateTaken.localeCompare(a.dateTaken);
}

type Props = {
  filters: ExamFilterSelection;
  onFiltersChange: (filters: ExamFilterSelection) => void;
};

/*
 * The last response, tagged with the query it answers. Loading is "the
 * latest response isn't for the current query", so a filter change shows
 * Loading straight away without a separate flag to keep in sync.
 */
type LoadedExams =
  | { query: string; exams: ExamResultCardDto[]; error: null }
  | { query: string; exams: null; error: string };

export default function ExamResults({ filters, onFiltersChange }: Props) {
  const [topics, setTopics] = useState<LookupOptionDto[]>([]);
  const [loaded, setLoaded] = useState<LoadedExams | null>(null);
  const query = examFiltersQuery(filters);

  useEffect(() => {
    const controller = new AbortController();

    // The topic filter just has fewer choices if this fails.
    async function loadTopics() {
      try {
        const lookups = await fetchJson<LookupsDto>("/api/lookups", { signal: controller.signal });
        setTopics(lookups.topics);
      } catch (err) {
        if (!isAbortError(err)) console.error("[ExamResults] topics failed to load", err);
      }
    }

    void loadTopics();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    // Aborting on a filter change stops an older, slower response from
    // replacing a newer one.
    const controller = new AbortController();

    async function loadExams() {
      try {
        const exams = await fetchJson<ExamResultCardDto[]>(`/api/exams?${query}`, {
          signal: controller.signal,
        });
        setLoaded({ query, exams, error: null });
      } catch (err) {
        if (isAbortError(err)) return;
        setLoaded({ query, exams: null, error: errorMessage(err, "Exams couldn't be loaded.") });
      }
    }

    void loadExams();
    return () => controller.abort();
  }, [query]);

  function handleDaysChange(e: React.ChangeEvent<HTMLSelectElement>) {
    onFiltersChange({ ...filters, days: e.target.value });
  }

  function handleTopicChange(e: React.ChangeEvent<HTMLSelectElement>) {
    onFiltersChange({ ...filters, topicId: e.target.value });
  }

  const current = loaded?.query === query ? loaded : null;
  const slowMessage = useSlowRequestNotice(current === null);

  // #region Tailwind utility consts
  const wrapperCls =
    "bg-card rounded-xl shadow p-6 grid grid-rows-[auto_1fr] gap-4 h-full min-h-0";
  const filterRowCls = "grid grid-flow-col auto-cols-max items-center gap-3";
  const titleCls = "text-xl font-bold text-neutral-800 mr-1";
  const filterSelectCls =
    "border border-neutral-200 rounded-lg px-3 py-1.5 text-sm text-neutral-800 " +
    "bg-card hover:bg-neutral-50 focus:outline-none focus:ring-2 " +
    "focus:ring-primary-400 cursor-pointer";
  const statusTextCls = "text-neutral-400 text-sm";
  const errorTextCls = "text-danger-600 text-sm";
  // Takes the height left under the filters and scrolls inside the card
  // background. p-1/-m-1 keeps card shadows from being clipped at the edges
  // without shifting the cards out of line with the title.
  const cardsGridCls =
    "min-h-0 overflow-y-auto p-1 -m-1 " +
    "flex flex-wrap content-start gap-3 justify-start";
  // #endregion

  function renderBody() {
    if (current === null) {
      return (
        <div>
          <p className={statusTextCls}>Loading...</p>
          <SlowRequestNotice message={slowMessage} />
        </div>
      );
    }
    if (current.error !== null) {
      return <p className={errorTextCls}>{current.error}</p>;
    }
    if (current.exams.length === 0) {
      return <p className={statusTextCls}>No exams found.</p>;
    }
    return (
      <div className={cardsGridCls}>
        {[...current.exams].sort(newestFirst).map((exam) => (
          <ExamResultCard key={exam.examId} exam={exam} />
        ))}
      </div>
    );
  }

  return (
    <div className={wrapperCls}>
      <div className={filterRowCls}>
        <h2 className={titleCls}>Exam Results</h2>

        <select value={filters.days} onChange={handleDaysChange} className={filterSelectCls}>
          {DATE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>

        <select value={filters.topicId} onChange={handleTopicChange} className={filterSelectCls}>
          <option value="">All topics</option>
          {topics.map((topic) => (
            <option key={topic.id} value={String(topic.id)}>{topic.displayText}</option>
          ))}
        </select>
      </div>

      {renderBody()}
    </div>
  );
}
