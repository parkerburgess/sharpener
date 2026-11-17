import type { Lookups, TopicQuestionCounts } from "@/lib/dal/types";
import { fetchJson } from "@/lib/fetch-json";

export type LookupsAndCounts = {
  lookups: Lookups;
  topicCounts: TopicQuestionCounts[];
};

// What Exam Set Up and Question Management both start from.
export async function fetchLookupsAndCounts(): Promise<LookupsAndCounts> {
  const [lookups, topicCounts] = await Promise.all([
    fetchJson<Lookups>("/api/lookups"),
    fetchJson<TopicQuestionCounts[]>("/api/question-counts"),
  ]);
  return { lookups, topicCounts };
}
