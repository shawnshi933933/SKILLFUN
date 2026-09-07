const LICENSE_FILE_NAMES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "COPYING", "COPYING.md"];
export const PERMISSIVE_LICENSES = new Set([
  "mit", "apache-2.0", "bsd-2-clause", "bsd-3-clause", "isc",
  "0bsd", "unlicense", "cc0-1.0", "mpl-2.0",
]);
export type SkillsShRow = {
  rank: number;
  skillName: string;
  repoUrl: string;
  skillsShUrl: string;
  installCount: number;
  sourceId?: string;
};

export type LicenseResolution = {
  license: string;
  path: string | null;
  reason: string | null;
};

function canonicalRepo(repo: string): boolean {
  return /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.test(repo);
}

function parseCount(value: string): number {
  const match = value.trim().replace(/,/g, "").match(/^([\d.]+)\s*([KMB])?$/i);
  if (!match) return 0;
  const multiplier = match[2]?.toUpperCase() === "K" ? 1e3
    : match[2]?.toUpperCase() === "M" ? 1e6
      : match[2]?.toUpperCase() === "B" ? 1e9 : 1;
  return Math.round(Number(match[1]) * multiplier);
}

export function parseSkillsShHtml(html: string): SkillsShRow[] {
  const out: SkillsShRow[] = [];
  const seen = new Set<string>();
  const anchors = html.matchAll(/<a\b[^>]*class="[^"]*\bgroup\b[^"]*"[^>]*href="\/([^"#?]+)"[^>]*>([\s\S]*?)<\/a>/gi);
  for (const match of anchors) {
    const parts = match[1].split("/").filter(Boolean);
    if (parts.length < 3) continue;
    const body = match[2];
    const rank = Number(body.match(/<span[^>]*>(\d{1,4})<\/span>/i)?.[1]);
    const skillName = body.match(/<h3[^>]*>([^<]+)<\/h3>/i)?.[1]?.trim();
    const repoUrl = body.match(/<p[^>]*>([^<]+)<\/p>/i)?.[1]?.trim();
    if (!rank || !skillName || !repoUrl || !canonicalRepo(repoUrl)) continue;
    const identity = `${repoUrl.toLowerCase()}/${parts.slice(2).join("/").toLowerCase()}`;
    if (seen.has(identity)) continue;
    const spanValues = [...body.matchAll(/<span[^>]*>([\d,.]+\s*[KMB]?)<\/span>/gi)].map(m => m[1]);
    seen.add(identity);
    out.push({
      rank,
      skillName: skillName.slice(0, 200),
      repoUrl,
      skillsShUrl: `https://skills.sh/${match[1]}`,
      installCount: parseCount(spanValues.at(-1) ?? "0"),
    });
  }
  return out.sort((a, b) => a.rank - b.rank || b.installCount - a.installCount);
}

/**
 * Normalize the authenticated skills.sh API response. The API is the
 * authoritative paginated source; HTML remains a deliberately marked
 * best-effort fallback for environments without Vercel OIDC.
 */
export function parseSkillsShApi(payload: unknown, page = 0, perPage = 100): SkillsShRow[] {
  return parseSkillsShApiPage(payload, page, perPage).rows;
}

export type SkillsShApiPage = {
  rows: SkillsShRow[];
  rawCount: number;
  pagination: { page: number; perPage: number; total: number } | null;
};

export function parseSkillsShApiPage(payload: unknown, page = 0, perPage = 100): SkillsShApiPage {
  const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const raw = Array.isArray(body.skills) ? body.skills : Array.isArray(body.data) ? body.data : [];
  const paginationBody = body.pagination && typeof body.pagination === "object"
    ? body.pagination as Record<string, unknown>
    : null;
  const parsedPagination = paginationBody
    ? {
        page: Number(paginationBody.page),
        perPage: Number(paginationBody.perPage ?? paginationBody.per_page),
        total: Number(paginationBody.total),
      }
    : null;
  const pagination = parsedPagination
    && Number.isInteger(parsedPagination.page) && parsedPagination.page >= 0
    && Number.isInteger(parsedPagination.perPage) && parsedPagination.perPage > 0 && parsedPagination.perPage <= 500
    && Number.isInteger(parsedPagination.total) && parsedPagination.total >= 0
      ? parsedPagination
      : null;
  const effectivePage = pagination?.page ?? page;
  const effectivePerPage = pagination?.perPage ?? perPage;
  const rows = raw.flatMap((item, index) => {
    if (!item || typeof item !== "object") return [];
    const skill = item as Record<string, unknown>;
    const id = String(skill.id ?? "");
    const source = String(skill.source ?? "");
    const idSegments = id.split("/").filter(Boolean);
    if (idSegments.length < 3 || idSegments.join("/") !== id) return [];
    if (!idSegments.slice(0, 2).every(segment => /^[A-Za-z0-9_.-]+$/.test(segment))) return [];
    const repoUrl = `${idSegments[0]}/${idSegments[1]}`;
    if (source.toLowerCase() !== repoUrl.toLowerCase()) return [];
    const skillName = String(skill.name ?? skill.slug ?? id.split("/").at(-1) ?? "").trim();
    const skillsShUrl = String(skill.url ?? "");
    if (!skillName || !skillsShUrl) return [];
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(skillsShUrl);
    } catch {
      return [];
    }
    if (
      parsedUrl.protocol !== "https:"
      || !["skills.sh", "www.skills.sh"].includes(parsedUrl.hostname.toLowerCase())
      || parsedUrl.username
      || parsedUrl.password
      || parsedUrl.search
      || parsedUrl.hash
      || parsedUrl.pathname.split("/").filter(Boolean).join("/") !== id
    ) return [];
    const numeric = skill.installCount ?? skill.installs ?? skill.downloads ?? skill.install_count;
    const installCount = typeof numeric === "number" ? numeric : parseCount(String(numeric ?? "0"));
    const rankValue = skill.rank === undefined
      ? effectivePage * effectivePerPage + index + 1
      : Number(skill.rank);
    if (!Number.isInteger(rankValue) || rankValue < 1) return [];
    return [{
      rank: rankValue,
      skillName: skillName.slice(0, 200),
      repoUrl,
      skillsShUrl,
      installCount,
      sourceId: id || undefined,
    }];
  });
  return { rows, rawCount: raw.length, pagination };
}

export function selectSkillManifestPath(paths: string[], skillPath: string): string | null {
  const normalized = skillPath.replace(/^\/+|\/+$/g, "");
  const slug = normalized.split("/").filter(Boolean).at(-1)?.toLowerCase();
  const manifests = paths.filter(path => /(^|\/)SKILL\.md$/i.test(path));
  const direct = [...new Set([
    `${normalized}/SKILL.md`,
    `skills/${normalized}/SKILL.md`,
    `${normalized}/skill.md`,
    "SKILL.md",
  ])];
  const slugMatches = slug
    ? manifests.filter(path => path.split("/").at(-2)?.toLowerCase() === slug)
    : [];
  const directMatch = direct.find(candidate => manifests.some(path => path.toLowerCase() === candidate.toLowerCase()));
  if (directMatch) return manifests.find(path => path.toLowerCase() === directMatch.toLowerCase()) ?? directMatch;
  return slugMatches.length === 1 ? slugMatches[0] : null;
}

function normalizeSpdx(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  const aliases: Record<string, string> = {
    apache2: "apache-2.0",
    apache20: "apache-2.0",
    "apache-2": "apache-2.0",
    bsd2: "bsd-2-clause",
    bsd3: "bsd-3-clause",
    mpl2: "mpl-2.0",
    cc0: "cc0-1.0",
  };
  return aliases[normalized.replace(/[.\s-]/g, "")] ?? normalized;
}

export function detectLicenseText(text: string): string {
  const spdxExpression = text.match(/SPDX-License-Identifier:\s*([^\r\n]+)/i)?.[1]?.trim();
  if (spdxExpression) {
    return normalizeSpdx(spdxExpression);
  }
  return /MIT License/i.test(text) ? "mit"
    : /Apache License[\s\S]{0,120}Version 2\.0/i.test(text) ? "apache-2.0"
      : /Mozilla Public License[\s\S]{0,120}(?:Version )?2\.0/i.test(text) ? "mpl-2.0"
        : /ISC License/i.test(text) ? "isc"
          : /BSD 3-Clause/i.test(text) ? "bsd-3-clause"
            : /BSD 2-Clause/i.test(text) ? "bsd-2-clause"
              : /CC0 1\.0|Creative Commons Zero v?1\.0/i.test(text) ? "cc0-1.0"
                : /The Unlicense/i.test(text) ? "unlicense"
                  : /BSD Zero Clause|0BSD/i.test(text) ? "0bsd"
                    : "unknown";
}

/**
 * Bind a license to the selected SKILL.md. The nearest directory wins:
 * manifest directory, each parent directory, then repository root. Multiple
 * files at the same level are compared so conflicts can be reported. License
 * findings are advisory to Ranked Mint; callers decide how to present them.
 */
export function resolveLicenseForManifest(files: Map<string, string>, manifestPath: string): LicenseResolution {
  const normalizedManifest = manifestPath.replace(/^\/+|\/+$/g, "");
  const parts = normalizedManifest.split("/");
  parts.pop();
  const directories: string[] = [];
  for (let length = parts.length; length >= 0; length--) directories.push(parts.slice(0, length).join("/"));

  for (const directory of directories) {
    const entries = [...files.entries()]
      .filter(([path]) => {
        const normalized = path.replace(/^\/+|\/+$/g, "");
        const slash = normalized.lastIndexOf("/");
        const parent = slash >= 0 ? normalized.slice(0, slash) : "";
        const name = slash >= 0 ? normalized.slice(slash + 1) : normalized;
        return parent.toLowerCase() === directory.toLowerCase()
          && LICENSE_FILE_NAMES.some(candidate => candidate.toLowerCase() === name.toLowerCase());
      })
      .sort(([left], [right]) => left.localeCompare(right));
    if (!entries.length) continue;

    const detected = entries.map(([path, text]) => ({ path, license: detectLicenseText(text) }));
    const licenses = new Set(detected.map(item => item.license));
    if (licenses.size !== 1) {
      return {
        license: [...licenses].sort().join(" / "),
        path: null,
        reason: `License warning: conflicting license files in ${directory || "repository root"}`,
      };
    }
    const [selected] = detected;
    if (!selected.license || !PERMISSIVE_LICENSES.has(selected.license)) {
      return {
        license: selected.license || "unknown",
        path: selected.path,
        reason: `License warning: unknown or non-permissive license at ${selected.path}`,
      };
    }
    return { license: selected.license, path: selected.path, reason: null };
  }

  return {
    license: "unknown",
    path: null,
    reason: `License warning: no license file found for ${normalizedManifest}`,
  };
}
