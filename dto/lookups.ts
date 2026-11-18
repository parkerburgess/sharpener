// DTOs are the only contract components know about. They are plain,
// serializable shapes (strings / numbers / booleans / null) that the API
// routes hydrate from the DAL's domain types and send as JSON.

export interface LookupOptionDto {
  id: number;
  displayText: string;
}

// GET /api/lookups. Each list is in id order.
export interface LookupsDto {
  levels: LookupOptionDto[];
  topics: LookupOptionDto[];
  questionTypes: LookupOptionDto[];
}

/*
 * GET /api/question-counts, one per topic, in no particular order. Each
 * breakdown sums to totalCount on its own. The maps are keyed by LevelId /
 * QuestionTypeId; a missing key means zero.
 */
export interface TopicQuestionCountsDto {
  topicId: number;
  displayText: string;
  totalCount: number;
  countsByLevelId: Record<number, number>;
  countsByQuestionTypeId: Record<number, number>;
}
