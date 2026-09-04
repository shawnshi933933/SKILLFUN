import {
  normalizeSkillPath,
  parseGitHubSource,
  hashSkillContent,
} from "./skill-source-identity.ts";

export {
  normalizeSkillPath,
  parseGitHubSource,
  canonicalGitHubSkillIdentity,
  hashSkillContent,
} from "./skill-source-identity.ts";
import type { SkillsShRow } from "./ranked-mint-parser.js";

type ImportedSourceRecord = {
  repoUrl?: string | null;
  manifestOwner?: string | null;
  sourceIdentity?: string | null;
  skillPath?: string | null;
  status?: string | null;
  excludeFutureRuns?: boolean | null;
};

export type ImportedSourceIndex = {
  exactPaths: Set<string>;
  excludedExactPaths: Set<string>;
  slugsByRepo: Map<string, Set<string>>;
  repositoryOnly: Set<string>;
};

export function skillsShPathHint(skillsShUrl: string): string {
  try {
    return new URL(skillsShUrl).pathname.split("/").filter(Boolean).slice(2).join("/");
  } catch {
    return "";
  }
}

export function rankedCandidateSource(row: SkillsShRow): {
  repoUrl: string;
  skillPath: string;
  sourceIdentity: string;
} {
  const repo = parseGitHubSource(row.repoUrl)?.repo ?? row.repoUrl.toLowerCase();
  const skillPath = normalizeSkillPath(skillsShPathHint(row.skillsShUrl));
  return {
    repoUrl: skillPath ? `${repo}/tree/HEAD/${skillPath}` : row.repoUrl,
    skillPath,
    sourceIdentity: `${repo}:${skillPath}`,
  };
}

export function matchesFrozenSkillContent(content: string, expectedSha256: string): boolean {
  return hashSkillContent(content) === expectedSha256;
}

export function rankedCandidateExclusionIdentity(record: ImportedSourceRecord): string | null {
  const identity = record.sourceIdentity?.match(/^([^:]+):(.+)$/);
  if (identity) {
    const source = parseGitHubSource(identity[1]);
    const path = normalizeSkillPath(identity[2]);
    if (source?.repo && path) return `${source.repo}:${path}`;
  }
  const source = record.repoUrl ? parseGitHubSource(record.repoUrl) : null;
  const path = normalizeSkillPath(record.skillPath ?? source?.path ?? "");
  return source?.repo && path ? `${source.repo}:${path}` : null;
}

function addPath(index: ImportedSourceIndex, repo: string | null, path: string | null | undefined): void {
  if (!repo || !path) return;
  const normalized = normalizeSkillPath(path);
  if (!normalized) return;
  index.exactPaths.add(`${repo}:${normalized}`);
  const slug = normalized.split("/").at(-1);
  if (!slug) return;
  const key = `${repo}:${slug}`;
  const paths = index.slugsByRepo.get(key) ?? new Set<string>();
  paths.add(normalized);
  index.slugsByRepo.set(key, paths);
}

export function buildImportedSourceIndex(records: ImportedSourceRecord[]): ImportedSourceIndex {
  const index: ImportedSourceIndex = {
    exactPaths: new Set(),
    excludedExactPaths: new Set(),
    slugsByRepo: new Map(),
    repositoryOnly: new Set(),
  };
  for (const record of records) {
    const failedOrSkipped = record.status === "skipped" || record.status === "failed";
    if (failedOrSkipped && !record.excludeFutureRuns) continue;
    const excludedIdentity = failedOrSkipped ? rankedCandidateExclusionIdentity(record) : null;
    if (failedOrSkipped) {
      if (!excludedIdentity) continue;
      index.excludedExactPaths.add(excludedIdentity);
      continue;
    }
    const identity = record.sourceIdentity?.match(/^([^:]+):(.+)$/);
    const identitySource = identity ? parseGitHubSource(identity[1]) : null;
    addPath(index, identitySource?.repo ?? null, identity?.[2]);

    for (const value of [record.repoUrl, record.manifestOwner]) {
      const source = value ? parseGitHubSource(value) : null;
      if (!source) continue;
      const path = record.skillPath ? normalizeSkillPath(record.skillPath) : source.path;
      if (path) addPath(index, source.repo, path);
      else index.repositoryOnly.add(source.repo);
    }
  }
  return index;
}

export function isImportedRankedRow(row: SkillsShRow, index: ImportedSourceIndex): boolean {
  const repo = parseGitHubSource(row.repoUrl)?.repo ?? null;
  const hint = normalizeSkillPath(skillsShPathHint(row.skillsShUrl));
  if (!repo || !hint) return false;
  if (index.excludedExactPaths.has(`${repo}:${hint}`)) return true;
  // A legacy import with no path cannot be safely distinguished from another
  // Skill in that repository, so fail closed and exclude the repository.
  if (index.repositoryOnly.has(repo)) return true;
  if (index.exactPaths.has(`${repo}:${hint}`)) return true;

  const withoutSkillsPrefix = hint.replace(/^skills\//, "");
  if (withoutSkillsPrefix !== hint && index.exactPaths.has(`${repo}:${withoutSkillsPrefix}`)) return true;

  if (hint.includes("/")) return false;
  const slug = hint.split("/").at(-1);
  return Boolean(slug && index.slugsByRepo.get(`${repo}:${slug}`)?.size === 1);
}

export function filterRankedRows(
  rows: SkillsShRow[],
  limit: number,
  index: ImportedSourceIndex,
  seen = new Set<string>(),
): { rows: SkillsShRow[]; scanned: number; excluded: number; duplicateRows: number } {
  const selected: SkillsShRow[] = [];
  let scanned = 0;
  let excluded = 0;
  let duplicateRows = 0;
  for (const row of rows) {
    if (selected.length >= limit) break;
    scanned++;
    const identity = row.sourceId?.toLowerCase() ?? `${row.repoUrl.toLowerCase()}:${skillsShPathHint(row.skillsShUrl).toLowerCase()}`;
    if (seen.has(identity)) {
      duplicateRows++;
      continue;
    }
    seen.add(identity);
    if (isImportedRankedRow(row, index)) {
      excluded++;
      continue;
    }
    selected.push(row);
  }
  return { rows: selected, scanned, excluded, duplicateRows };
}