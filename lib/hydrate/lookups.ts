import type { LookupItem, Lookups, TopicQuestionCounts } from "@/lib/dal/types";
import type { LookupOptionDto, LookupsDto, TopicQuestionCountsDto } from "@/dto";

function toLookupOptionDto(item: LookupItem): LookupOptionDto {
  return {
    id: item.id,
    displayText: item.displayText,
  };
}

export function toLookupsDto(lookups: Lookups): LookupsDto {
  return {
    levels: lookups.levels.map(toLookupOptionDto),
    topics: lookups.topics.map(toLookupOptionDto),
    questionTypes: lookups.questionTypes.map(toLookupOptionDto),
  };
}

export function toTopicQuestionCountsDto(counts: TopicQuestionCounts): TopicQuestionCountsDto {
  return {
    topicId: counts.topicId,
    displayText: counts.displayText,
    totalCount: counts.totalCount,
    countsByLevelId: { ...counts.countsByLevelId },
    countsByQuestionTypeId: { ...counts.countsByQuestionTypeId },
  };
}
