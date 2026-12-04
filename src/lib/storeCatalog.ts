import type { StoreSkillItem } from "./types";

export const RECOMMENDED_SKILL_ID = "skill-router";

/**
 * Selects the pinned "Recommended Skill" for the Skills Store spotlight.
 * Always prioritizes `skill-router` when present in the catalog, falling back
 * to the first skill marked `featured: true` only if `skill-router` is absent.
 */
export function selectFeaturedStoreSkill(skills: readonly StoreSkillItem[]): StoreSkillItem | null {
  return (
    skills.find((s) => s.id === RECOMMENDED_SKILL_ID) ??
    skills.find((s) => Boolean(s.featured)) ??
    null
  );
}
