import type { DbSkill, MarketListParams } from "./api";

export const BUNDLE_SKILL_PAGE_SIZE = 24;

type SkillSort = NonNullable<MarketListParams["sort"]>;
type SortDirection = NonNullable<MarketListParams["dir"]>;

interface BundleSkillPickerQuery {
  page: number;
  search: string;
  activeTag: string | null;
  sort: SkillSort;
  dir: SortDirection;
}

export function buildBundleSkillPickerParams({
  page,
  search,
  activeTag,
  sort,
  dir,
}: BundleSkillPickerQuery): MarketListParams {
  return {
    page,
    limit: BUNDLE_SKILL_PAGE_SIZE,
    search: search.trim() || undefined,
    tags: activeTag || undefined,
    sort,
    dir,
  };
}

export function toggleSelectedSkill(skills: DbSkill[], skill: DbSkill): DbSkill[] {
  return skills.some((selected) => selected.skillId === skill.skillId)
    ? skills.filter((selected) => selected.skillId !== skill.skillId)
    : [...skills, skill];
}