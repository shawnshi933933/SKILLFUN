import crypto from "node:crypto";
import type { SkillsShRow } from "./ranked-mint-parser.js";

type ImportedSourceRecord = {
  repoUrl?: string | null;
  manifestOwner?: string | null;
  sourceIdentity?: string | null;
  skillPath?: string | null;
  status?: string | null;
};

export type ImportedSourceIndex = {
  exactPaths: Set<string>;
  slugsByRepo: Map<string, Set<string>>;
  repositoryOnly: Set<string>;
};

export function normalizeSkillPath(path: string): string {
  return path.replace(/^\/+|\/+$/g, "").replace(/\/?SKILL\.md$/i, "").toLowerCase();
}

export function parseGitHubSource(value: string): { repo: string; path: string | null } | null {
  let source = value.trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (!source) return null;
  if (/^git@github\.com:/i.test(source)) {
    source = source.replace(/^git@github\.com:/i, "");
  } else if (/^https?:\/\//i.test(source)) {
    try {
      const parsed = new URL(source);
      if (!/^(?:www\.)?github\.com$/i.test(parsed.hostname)) return null;
      source = parsed.pathname.replace(/^\/+/, "");
    } catch {
      return null;
    }
  } else {
    source = source.replace(/^(?:www\.)?github\.com\//i, "");
  }

  const segments = source.split("/").filter(Boolean);
  if (segments.length < 2 || !/^[A-Za-z0-9_.-]+$/.test(segments[0]) || !/^[A-Za-z0-9_.-]+(?:\.git)?$/.test(segments[1])) {
    return null;
  }
  const owner = segments[0].toLowerCase();
  const repository = segments[1].replace(/\.git$/i, "").toLowerCase();
  const tail = segments.slice(2);
  const path = tail[0]?.toLowerCase() === "tree" || tail[0]?.toLowerCase() === "blob"
    ? tail.slice(2).join("/")
    : tail.join("/");
  return { repo: `${owner}/${repository}`, path: path ? normalizeSkillPath(path) : null };
}

export function canonicalGitHubSkillIdentity(value: string): string | null {
  const source = parseGitHubSource(value);
  if (!source) return null;
  return source.path ? `${source.repo}:${source.path}` : source.repo;
}

export function hashSkillContent(content: string): string {
  const normalized = content.replace(/\r\n?/g, "\n").trim();
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function skillsShPathHint(skillsShUrl: string): string {
  try {
    return new URL(skillsShUrl).pathname.split("/").filter(Boolean).slice(2).join("/");
  } catch {
    return "";
  }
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
  const index: ImportedSourceIndex = { exactPaths: new Set(), slugsByRepo: new Map(), repositoryOnly: new Set() };
  for (const record of records) {
    if (record.status === "skipped" || record.status === "failed") continue;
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