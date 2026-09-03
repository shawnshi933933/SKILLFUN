const MAX_FILE_BYTES = 256 * 1024;
const RED_FLAGS = [
  /ignore (all |previous )?instructions/i,
  /system prompt/i,
  /prompt injection/i,
  /exfiltrat(e|ion)/i,
  /disable (security|sandbox)/i,
  /curl .*\|\s*(sh|bash)/i,
  /rm\s+-rf\s+[~/]/i,
  /base64\s+-d.{0,80}\|\s*(sh|bash)/i,
];

export type SkillsShRow = {
  rank: number;
  skillName: string;
  repoUrl: string;
  skillsShUrl: string;
  installCount: number;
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

export function scanSkillContent(content: string): string | null {
  if (content.length === 0 || Buffer.byteLength(content) > MAX_FILE_BYTES) {
    return "SKILL.md is empty or exceeds the 256KiB cap";
  }
  return RED_FLAGS.find(pattern => pattern.test(content))?.source ?? null;
}