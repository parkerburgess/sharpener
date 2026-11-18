import type { TopicRating } from "@/lib/dal/types";
import type { SkillRatingCardDto } from "@/dto";

export function toSkillRatingCardDto(rating: TopicRating): SkillRatingCardDto {
  return {
    topicId: rating.topicId,
    displayText: rating.displayText,
    averageScore: Math.round(rating.averageScore),
    examCount: rating.examCount,
  };
}
