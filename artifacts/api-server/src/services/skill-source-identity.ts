import crypto from "node:crypto";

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

type SkillSourceRecord = {
  repoUrl: string;
  manifestOwner?: string | null;
  meta?: Record<string, unknown> | null;
};

export function findDuplicateSkillSource<T extends SkillSourceRecord>(
  confirmedSkills: readonly T[],
  requestedRepoUrl: string,
): T | undefined {
  const requestedIdentity = canonicalGitHubSkillIdentity(requestedRepoUrl);
  return confirmedSkills.find(skill => {
    const storedIdentity = canonicalGitHubSkillIdentity(skill.repoUrl)
      ?? (skill.manifestOwner ? canonicalGitHubSkillIdentity(skill.manifestOwner) : null);
    return Boolean(requestedIdentity && requestedIdentity === storedIdentity);
  });
}