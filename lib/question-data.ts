import type { LookupsDto, TopicQuestionCountsDto } from "@/dto";
import { fetchJson } from "@/lib/fetch-json";

export type LookupsAndCounts = {
  lookups: LookupsDto;
  topicCounts: TopicQuestionCountsDto[];
};

function byDisplayText(a: TopicQuestionCountsDto, b: TopicQuestionCountsDto): number {
  return a.displayText.localeCompare(b.displayText);
}

// What Exam Set Up and Question Management both start from. Topics come
// back alphabetical.
export async function fetchLookupsAndCounts(): Promise<LookupsAndCounts> {
  const [lookups, topicCounts] = await Promise.all([
    fetchJson<LookupsDto>("/api/lookups"),
    fetchJson<TopicQuestionCountsDto[]>("/api/question-counts"),
  ]);
  return { lookups, topicCounts: [...topicCounts].sort(byDisplayText) };
}
