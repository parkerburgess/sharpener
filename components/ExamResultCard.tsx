"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ExamResultCardDto } from "@/dto";

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export default function ExamResultCard({ exam }: { exam: ExamResultCardDto }) {
  const router = useRouter();
  const titleRef = useRef<HTMLParagraphElement>(null);
  const [titleTruncated, setTitleTruncated] = useState(false);

  useEffect(() => {
    const el = titleRef.current;
    if (el) setTitleTruncated(el.scrollWidth > el.offsetWidth);
  }, [exam.title]);

  function handleReviewClick() {
    router.push(`/exam/${exam.examId}/review`);
  }

  const dateTaken = DATE_FORMAT.format(new Date(exam.dateTaken));
  const pctColor =
    exam.percentage >= 80 ? "text-success-600" :
    exam.percentage >= 60 ? "text-warning-600" : "text-danger-600";

  // #region Tailwind utility consts
  const cardCls =
    "bg-card rounded-xl shadow border border-neutral-200 p-4 grid gap-2 w-72";
  const headerRowCls = "grid grid-cols-[1fr_auto] items-start gap-2";
  const titleColCls = "grid min-w-0";
  const titleCls = "font-semibold text-neutral-800 truncate";
  const dateCls = "text-xs text-neutral-500";
  const reviewBtnCls =
    "text-neutral-400 hover:text-primary-600 transition cursor-pointer";
  const statsRowCls = "grid grid-cols-[4rem_1fr] items-start gap-4";
  const pctColCls = "grid justify-items-center";
  const pctValueCls = `text-3xl font-bold ${pctColor}`;
  const pctSubtextCls = "text-sm text-neutral-500";
  const levelBreakdownColCls = "grid gap-0.5";
  const levelRowCls = "grid grid-cols-[2.5rem_1fr] items-center gap-1 text-sm";
  const activeLevelScoreCls = "text-right font-medium tabular-nums text-neutral-700";
  const inactiveLevelScoreCls = "text-right font-medium tabular-nums text-neutral-300";
  const activeLevelNameCls = "text-neutral-500";
  const inactiveLevelNameCls = "text-neutral-300";
  // #endregion

  return (
    <div className={cardCls}>
      <div className={headerRowCls}>
        <div className={titleColCls}>
          <p
            ref={titleRef}
            className={titleCls}
            title={titleTruncated ? exam.title : undefined}
          >
            {exam.title}
          </p>
          <span className={dateCls}>{dateTaken}</span>
        </div>
        <button
          type="button"
          onClick={handleReviewClick}
          title="Review"
          aria-label="Review"
          className={reviewBtnCls}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>
      <div className={statsRowCls}>
        <div className={pctColCls}>
          <span className={pctValueCls}>{exam.percentage}%</span>
          <span className={pctSubtextCls}>
            {exam.correctCount}/{exam.totalCount}
          </span>
        </div>
        <div className={levelBreakdownColCls}>
          {/* The server sends every level, in order, with 0/0 for unused ones. */}
          {exam.levelBreakdown.map((breakdown) => {
            const isActive = breakdown.total > 0;
            return (
              <div key={breakdown.level} className={levelRowCls}>
                <span className={isActive ? activeLevelScoreCls : inactiveLevelScoreCls}>
                  {breakdown.correct}/{breakdown.total}
                </span>
                <span className={isActive ? activeLevelNameCls : inactiveLevelNameCls}>
                  {breakdown.level}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
