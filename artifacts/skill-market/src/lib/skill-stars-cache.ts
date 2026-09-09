import type { DbSkill } from "@/lib/api";

type SkillStars = Pick<
  DbSkill,
  "skillId" | "githubStars" | "githubStarsUpdatedAt" | "githubStarsCached"
>;

type SkillListCache = {
  skills: DbSkill[];
};

export function syncSkillStarsInListCache<T>(
  current: T,
  detail: SkillStars,
): T {
  if (
    !current ||
    typeof current !== "object" ||
    !Array.isArray((current as Partial<SkillListCache>).skills)
  ) {
    return current;
  }

  let changed = false;
  const skills = (current as unknown as SkillListCache).skills.map((skill) => {
    if (skill.skillId !== detail.skillId) return skill;
    if (
      skill.githubStars === detail.githubStars &&
      skill.githubStarsUpdatedAt === detail.githubStarsUpdatedAt &&
      skill.githubStarsCached === detail.githubStarsCached
    ) {
      return skill;
    }

    changed = true;
    return {
      ...skill,
      githubStars: detail.githubStars,
      githubStarsUpdatedAt: detail.githubStarsUpdatedAt,
      githubStarsCached: detail.githubStarsCached,
    };
  });

  if (!changed) return current;
  return { ...current, skills } as T;
}