import type { ExamFilters } from "@/lib/dal";
import { parsePositiveInt } from "@/lib/request-parsing";

/*
 * Reads ?days= and ?topicId= the same way for /api/exams and /api/skills,
 * so Exam Results and Skills Rating always filter identically.
 * Missing or empty values mean "no filter". Returns null when a value is
 * present but isn't a positive whole number.
 */
export function parseExamFilters(searchParams: URLSearchParams): ExamFilters | null {
  const daysParam = searchParams.get("days");
  const topicIdParam = searchParams.get("topicId");

  const filters: ExamFilters = {};
  if (daysParam) {
    const days = parsePositiveInt(daysParam);
    if (days === null) return null;
    filters.days = days;
  }
  if (topicIdParam) {
    const topicId = parsePositiveInt(topicIdParam);
    if (topicId === null) return null;
    filters.topicId = topicId;
  }
  return filters;
}

/*
 * The filter dropdowns' current values, as the <select> elements hold them.
 * An empty string means "All".
 */
export type ExamFilterSelection = {
  days: string;
  topicId: string;
};

export function examFiltersQuery(selection: ExamFilterSelection): string {
  const params = new URLSearchParams();
  if (selection.days) params.set("days", selection.days);
  if (selection.topicId) params.set("topicId", selection.topicId);
  return params.toString();
}
