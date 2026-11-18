"use client";

import { useEffect, useState } from "react";
import type { SkillRatingCardDto } from "@/dto";
import SkillsRatingCard from "@/components/SkillsRatingCard";
import { examFiltersQuery } from "@/lib/exam-filters";
import type { ExamFilterSelection } from "@/lib/exam-filters";
import { errorMessage, fetchJson, isAbortError } from "@/lib/fetch-json";

function byTopicName(a: SkillRatingCardDto, b: SkillRatingCardDto): number {
  return a.displayText.localeCompare(b.displayText);
}

type Props = {
  // The Exam Results filters, so the ratings cover the same exams.
  filters: ExamFilterSelection;
};

// Same pattern as ExamResults: the response is tagged with its query.
type LoadedRatings =
  | { query: string; ratings: SkillRatingCardDto[]; error: null }
  | { query: string; ratings: null; error: string };

export default function SkillsRating({ filters }: Props) {
  const [loaded, setLoaded] = useState<LoadedRatings | null>(null);
  const query = examFiltersQuery(filters);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRatings() {
      try {
        const ratings = await fetchJson<SkillRatingCardDto[]>(`/api/skills?${query}`, {
          signal: controller.signal,
        });
        setLoaded({ query, ratings, error: null });
      } catch (err) {
        if (isAbortError(err)) return;
        setLoaded({
          query,
          ratings: null,
          error: errorMessage(err, "Skill ratings couldn't be loaded."),
        });
      }
    }

    void loadRatings();
    return () => controller.abort();
  }, [query]);

  const current = loaded?.query === query ? loaded : null;
  const isFiltered = filters.days !== "" || filters.topicId !== "";
  const emptyMessage = isFiltered
    ? "No exams match the Exam Results filters."
    : "No exam data yet.";

  // #region Tailwind utility consts
  const wrapperCls = "bg-card rounded-xl shadow p-6 grid gap-4";
  const titleCls = "text-xl font-bold text-neutral-800";
  const statusTextCls = "text-neutral-400 text-sm";
  const errorTextCls = "text-danger-600 text-sm";
  const cardsRowCls = "grid grid-flow-col auto-cols-max gap-3";
  // #endregion

  function renderBody() {
    if (current === null) return <p className={statusTextCls}>Loading...</p>;
    if (current.error !== null) return <p className={errorTextCls}>{current.error}</p>;
    if (current.ratings.length === 0) return <p className={statusTextCls}>{emptyMessage}</p>;
    return (
      <div className={cardsRowCls}>
        {[...current.ratings].sort(byTopicName).map((rating) => (
          <SkillsRatingCard key={rating.topicId} rating={rating} />
        ))}
      </div>
    );
  }

  return (
    <div className={wrapperCls}>
      <h2 className={titleCls}>Skills Rating</h2>
      {renderBody()}
    </div>
  );
}
