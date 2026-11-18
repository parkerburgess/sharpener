// GET /api/skills, one per topic tested, in no particular order.
export interface SkillRatingCardDto {
  topicId: number;
  displayText: string;
  averageScore: number; // whole number, 0-100
  examCount: number;
}
