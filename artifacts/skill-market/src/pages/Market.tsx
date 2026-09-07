import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useSearch, Link } from "wouter";
import Navbar from "@/components/Navbar";
import SkillCard, { type SkillCardData } from "@/components/SkillCard";
import BundleCard, { type BundleCardData } from "@/components/BundleCard";
import { useSkills, useBundles, useMarketTags, usePlatformStats } from "@/hooks/use-skills";
import { type DbSkill, type DbBundle } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Search, SlidersHorizontal, Bot, Layers, Zap, Loader2, AlertCircle } from "lucide-react";

// ── Sort options ──────────────────────────────────────────────────────────────
type SortKey = "most_used" | "stars" | "bundles" | "newest" | "price";
type SortDir = "asc" | "desc";

/** Default direction for each sort key */
const DEFAULT_DIR: Record<SortKey, SortDir> = {
  most_used: "desc",
  stars:     "desc",
  bundles:   "desc",
  newest:    "desc",
  price:     "asc",
};

const SKILL_SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "most_used", label: "🔥 Most Used" },
  { key: "stars",     label: "⭐ Stars" },
  { key: "bundles",   label: "📦 Bundles" },
  { key: "newest",    label: "🕐 Newest" },
  { key: "price",     label: "💰 Price" },
];

const BUNDLE_SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "most_used", label: "🔥 Most Used" },
  { key: "newest",    label: "🕐 Newest" },
  { key: "price",     label: "💰 Price" },
];

/** Adapt a DbSkill to the shape SkillCard expects */
function adaptSkill(s: DbSkill) {
  const meta = s.meta as Record<string, unknown>;
  return {
    id:                s.skillId,
    name:              (meta.name as string | undefined) ?? s.repoUrl.split("/").pop() ?? s.skillId,
    description:       (meta.description as string | undefined) ?? s.repoUrl,
    basePrice:         (meta.basePrice as number | undefined) ?? 0,
    invocations:       Number(s.invocationCount ?? (meta.invocations as number | undefined) ?? 0),
    volume:            (meta.volume as number | undefined) ?? 0,
    creatorShare:      (meta.creatorShare as number | undefined) ?? 80,
    ownerShare:        (meta.ownerShare as number | undefined) ?? 10,
    royaltyRate:       (meta.royaltyRate as number | undefined) ?? 5,
    encryptionEnabled: !!s.rootHash,
    isTimelockPending: false,
    contentHash:       s.rootHash ?? "0x0000000000000000000000000000000000000000000000000000000000000000",
    tokenId:           s.tokenId,
    mintStatus:        s.mintStatus,
    ownerAddress:      s.ownerAddress,
    // Live badge = minted on-chain
    isLive:            s.mintStatus === "minted" || s.mintStatus === "claimed",
    // AI-generated tags from meta
    tags:              (meta.tags as string[] | undefined) ?? [],
    bundleCount:       s.bundleCount ?? 0,
    githubStars:       s.githubStars,
  };
}

/** Adapt a DbBundle to the shape BundleCard expects */
function adaptBundle(b: DbBundle & { skillCount?: number }) {
  const meta = b.meta as Record<string, unknown>;
  return {
    id:                  b.bundleId,
    name:                b.name,
    description:         b.description ?? "",
    curatorAddress:      b.ownerAddress,
    skillCount:          b.skillCount ?? 0,
    apy:                 (meta.apy as number | undefined) ?? 0,
    stakerPool:          (meta.stakerPool as number | undefined) ?? 0,
    invocations:         b.invocations ?? 0,
    curatorMarkup:       (meta.curatorMarkup as number | undefined) ?? 10,
    tags:                (meta.tags as string[] | undefined) ?? [],
    isLive:              true,
    servicePrice:        b.servicePrice,
  };
}

export default function Market() {
  const urlSearch = useSearch();
  const [tab, setTab] = useState<"skills" | "bundles">("skills");

  useEffect(() => {
    const params = new URLSearchParams(urlSearch);
    setTab(params.get("tab") === "bundles" ? "bundles" : "skills");
    const tagParam = params.get("tag");
    if (tagParam) {
      setSelectedTags(new Set([tagParam]));
    }
  }, [urlSearch]);

  const [search, setSearch]               = useState("");
  const [encryptedOnly, setEncryptedOnly] = useState(false);
  const [selectedTags, setSelectedTags]   = useState<Set<string>>(new Set());
  const [sortKey, setSortKey]             = useState<SortKey>("most_used");
  const [sortDir, setSortDir]             = useState<SortDir>("desc");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const PAGE_SIZE = 24;
  const [skillPage, setSkillPage] = useState(1);
  const [bundlePage, setBundlePage] = useState(1);
  const selectedTagsKey = useMemo(() => [...selectedTags].sort().join(","), [selectedTags]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  function handleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir(d => d === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortDir(DEFAULT_DIR[key]);
    }
  }

  const skillParams = useMemo(() => ({
    page: skillPage,
    limit: PAGE_SIZE,
    search: debouncedSearch || undefined,
    tags: selectedTagsKey || undefined,
    encrypted: encryptedOnly || undefined,
    sort: sortKey,
    dir: sortDir,
  }), [skillPage, debouncedSearch, selectedTagsKey, encryptedOnly, sortKey, sortDir]);
  const bundleParams = useMemo(() => ({
    page: bundlePage,
    limit: PAGE_SIZE,
    search: debouncedSearch || undefined,
    tags: selectedTagsKey || undefined,
    sort: (sortKey === "stars" || sortKey === "bundles" ? "most_used" : sortKey),
    dir: sortDir,
  }), [bundlePage, debouncedSearch, selectedTagsKey, sortKey, sortDir]);
  const { data: skillsData, isLoading: skillsLoading, isFetching: skillsFetching, error: skillsError } = useSkills(skillParams);
  const { data: bundlesData, isLoading: bundlesLoading, isFetching: bundlesFetching, error: bundlesError } = useBundles(bundleParams);
  const { data: tagsData } = useMarketTags();
  const { data: platformStats } = usePlatformStats();

  const skills  = useMemo(() => (skillsData?.skills  ?? []).map(adaptSkill), [skillsData]);
  const bundles = useMemo(() => (bundlesData?.bundles ?? []).map(adaptBundle), [bundlesData]);

  const allTags = useMemo(() => tagsData?.skillTags.map(item => item.tag) ?? [], [tagsData]);
  const allBundleTags = useMemo(() => tagsData?.bundleTags.map(item => item.tag) ?? [], [tagsData]);
  // Query results may get a new array identity after a background refresh even
  // when the visible tags have not changed. The string keys keep measurement
  // effects tied to actual tag-content changes instead.
  const allTagsKey = allTags.join("\u0001");
  const allBundleTagsKey = allBundleTags.join("\u0001");

  // Tag cloud collapse state
  const [showAllTags,        setShowAllTags]        = useState(false);
  const [showAllBundleTags,  setShowAllBundleTags]  = useState(false);
  const [tagsOverflow,       setTagsOverflow]       = useState(false);
  const [bundleTagsOverflow, setBundleTagsOverflow] = useState(false);
  // Dynamic 2-row heights computed from actual rendered tag height + gap
  const [twoRowHeight,       setTwoRowHeight]       = useState(58);
  const [bundleTwoRowHeight, setBundleTwoRowHeight] = useState(58);
  const tagCloudRef        = useRef<HTMLDivElement>(null);
  const bundleTagCloudRef  = useRef<HTMLDivElement>(null);
  const tagCloudMeasurementRef = useRef({ height: 58, overflow: false });
  const bundleTagCloudMeasurementRef = useRef({ height: 58, overflow: false });

  // Measure actual 2-row height using the first rendered tag button, then
  // watch for container-width changes via ResizeObserver so the clamp stays
  // correct after the viewport is resized.
  useLayoutEffect(() => {
    const element = tagCloudRef.current as HTMLDivElement;
    if (!element) return;

    let frameId: number | undefined;
    function measure() {
      if (frameId !== undefined) return;
      frameId = window.requestAnimationFrame(() => {
        frameId = undefined;
        const firstTag = element.querySelector<HTMLElement>("[data-tag-btn]");
        if (!firstTag) return;
        const h = firstTag.offsetHeight;
        const GAP = 6; // gap-1.5 = 6px
        const height = h * 2 + GAP;
        const overflow = element.scrollHeight > height + 2;
        const previous = tagCloudMeasurementRef.current;

        if (previous.height !== height) {
          previous.height = height;
          setTwoRowHeight(height);
        }
        if (previous.overflow !== overflow) {
          previous.overflow = overflow;
          setTagsOverflow(overflow);
        }
      });
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(element);
    return () => {
      ro.disconnect();
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  // Re-run when the Skills tab remounts, its tag list changes, or the cloud is
  // collapsed again (showAllTags→false). The tab dependency is essential because
  // switching away unmounts the ref without changing the tag list.
  }, [tab, allTagsKey, showAllTags]);

  useLayoutEffect(() => {
    const element = bundleTagCloudRef.current as HTMLDivElement;
    if (!element) return;

    let frameId: number | undefined;
    function measure() {
      if (frameId !== undefined) return;
      frameId = window.requestAnimationFrame(() => {
        frameId = undefined;
        const firstTag = element.querySelector<HTMLElement>("[data-tag-btn]");
        if (!firstTag) return;
        const h = firstTag.offsetHeight;
        const GAP = 6;
        const height = h * 2 + GAP;
        const overflow = element.scrollHeight > height + 2;
        const previous = bundleTagCloudMeasurementRef.current;

        if (previous.height !== height) {
          previous.height = height;
          setBundleTwoRowHeight(height);
        }
        if (previous.overflow !== overflow) {
          previous.overflow = overflow;
          setBundleTagsOverflow(overflow);
        }
      });
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(element);
    return () => {
      ro.disconnect();
      if (frameId !== undefined) window.cancelAnimationFrame(frameId);
    };
  // Keep the Bundle cloud in sync with the same tab-remount lifecycle.
  }, [tab, allBundleTagsKey, showAllBundleTags]);

  // Reset pages when filters / sort change
  useEffect(() => {
    setSkillPage((page) => page === 1 ? page : 1);
  }, [search, selectedTagsKey, sortKey, sortDir, encryptedOnly]);
  useEffect(() => {
    setBundlePage((page) => page === 1 ? page : 1);
  }, [search, selectedTagsKey, sortKey, sortDir]);

  function toggleTag(tag: string) {
    setSelectedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag);
      else next.add(tag);
      return next;
    });
  }

  const skillTotalPages = skillsData?.totalPages ?? 1;
  const bundleTotalPages = bundlesData?.totalPages ?? 1;

  // Clamp current page when filtered data shrinks (e.g. user adds a tag filter
  // while on page 3 and the result set now only spans 1 page).
  useEffect(() => {
    setSkillPage((page) => page > skillTotalPages ? skillTotalPages : page);
  }, [skillTotalPages]);
  useEffect(() => {
    setBundlePage((page) => page > bundleTotalPages ? bundleTotalPages : page);
  }, [bundleTotalPages]);

  const totalInvocations = platformStats?.totalInvocations ?? 0;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="max-w-7xl mx-auto px-4 pt-24 pb-16">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold">SkillFun Market</h1>
            <p className="text-muted-foreground mt-1">
              {(platformStats?.totalSkills ?? skillsData?.total ?? 0).toLocaleString()} Skills · {(platformStats?.totalBundles ?? bundlesData?.total ?? 0).toLocaleString()} Bundles
              {totalInvocations > 0 && ` · ${totalInvocations.toLocaleString()} total invocations`}
              {" "}
              <span className="inline-flex items-center gap-1 text-emerald-400 text-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live on 0G Mainnet
              </span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 bg-card border border-border rounded-lg p-1">
              <button
                onClick={() => { setTab("skills"); setSelectedTags(new Set()); setSortKey("most_used"); setSortDir("desc"); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === "skills" ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-foreground"}`}
                data-testid="tab-skills"
              >
                <Zap className="w-3.5 h-3.5" /> Skills
              </button>
              <button
                onClick={() => { setTab("bundles"); setSelectedTags(new Set()); setSortKey("most_used"); setSortDir("desc"); }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${tab === "bundles" ? "bg-accent/20 text-accent" : "text-muted-foreground hover:text-foreground"}`}
                data-testid="tab-bundles"
              >
                <Layers className="w-3.5 h-3.5" /> Bundles
              </button>
            </div>
          </div>
        </div>

        {/* Search + Filters */}
        <div className="flex flex-col md:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search skills, bundles..."
              className="pl-9 bg-card border-border"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="input-search"
            />
          </div>

          {tab === "skills" && (
            <button
              onClick={() => setEncryptedOnly(!encryptedOnly)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                encryptedOnly
                  ? "bg-primary/20 border-primary/30 text-primary"
                  : "bg-card border-border text-muted-foreground hover:text-foreground"
              }`}
              data-testid="filter-encrypted"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Encrypted
            </button>
          )}
        </div>

        {/* Sort pills */}
        <div className="flex flex-wrap items-center gap-1.5 mb-4" data-testid="sort-pills">
          <span className="text-xs text-muted-foreground mr-1">Sort:</span>
          {(tab === "skills" ? SKILL_SORT_OPTIONS : BUNDLE_SORT_OPTIONS).map((opt) => {
            const isActive = sortKey === opt.key;
            return (
              <button
                key={opt.key}
                onClick={() => handleSort(opt.key)}
                data-testid={`sort-${opt.key}`}
                className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                  isActive
                    ? "bg-primary/20 border-primary/40 text-primary"
                    : "bg-card border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
                {isActive && (
                  <span className="text-[10px] leading-none">
                    {sortDir === "asc" ? "↑" : "↓"}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tag cloud — skills tab */}
        {tab === "skills" && allTags.length > 0 && (
          <div className="mb-6" data-testid="tag-cloud">
            <div
              ref={tagCloudRef}
              className="flex flex-wrap items-center gap-1.5"
              style={{ maxHeight: showAllTags ? undefined : `${twoRowHeight}px`, overflow: "hidden" }}
            >
              <span className="text-xs text-muted-foreground mr-1">Tags:</span>
              {allTags.map((tag) => {
                const active = selectedTags.has(tag);
                return (
                  <button
                    key={tag}
                    data-tag-btn
                    onClick={() => toggleTag(tag)}
                    data-testid={`tag-${tag}`}
                    className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? "bg-accent/20 text-accent border-accent/40"
                        : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-border"
                    }`}
                  >
                    {active && <span className="mr-1">✕</span>}
                    {tag}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              {(tagsOverflow || showAllTags) && (
                <button
                  onClick={() => setShowAllTags(v => !v)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showAllTags ? "Show less ▴" : `Show all (${allTags.length}) ▾`}
                </button>
              )}
              {selectedTags.size > 0 && (
                <button
                  onClick={() => setSelectedTags(new Set())}
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
                  data-testid="tag-clear"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tag cloud — bundles tab */}
        {tab === "bundles" && allBundleTags.length > 0 && (
          <div className="mb-6" data-testid="bundle-tag-cloud">
            <div
              ref={bundleTagCloudRef}
              className="flex flex-wrap items-center gap-1.5"
              style={{ maxHeight: showAllBundleTags ? undefined : `${bundleTwoRowHeight}px`, overflow: "hidden" }}
            >
              <span className="text-xs text-muted-foreground mr-1">Tags:</span>
              {allBundleTags.map((tag) => {
                const active = selectedTags.has(tag);
                return (
                  <button
                    key={tag}
                    data-tag-btn
                    onClick={() => toggleTag(tag)}
                    data-testid={`bundle-tag-${tag}`}
                    className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${
                      active
                        ? "bg-accent/20 text-accent border-accent/40"
                        : "bg-card border-border text-muted-foreground hover:text-foreground hover:border-border"
                    }`}
                  >
                    {active && <span className="mr-1">✕</span>}
                    {tag}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              {(bundleTagsOverflow || showAllBundleTags) && (
                <button
                  onClick={() => setShowAllBundleTags(v => !v)}
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  {showAllBundleTags ? "Show less ▴" : `Show all (${allBundleTags.length}) ▾`}
                </button>
              )}
              {selectedTags.size > 0 && (
                <button
                  onClick={() => setSelectedTags(new Set())}
                  className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 transition-colors"
                  data-testid="bundle-tag-clear"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Loading states */}
        {((tab === "skills" ? skillsLoading : bundlesLoading)) && (
          <div className="flex items-center justify-center py-20 gap-2 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">Loading from 0G Mainnet…</span>
          </div>
        )}

        {/* Error states */}
        {((tab === "skills" ? skillsError : bundlesError)) && !(tab === "skills" ? skillsLoading : bundlesLoading) && (
          <div className="flex items-center gap-3 bg-destructive/10 border border-destructive/30 rounded-xl px-5 py-4 text-sm text-destructive mb-6">
            <AlertCircle className="w-5 h-5 shrink-0" />
            Failed to load data from API. Is the server running?
          </div>
        )}

        {/* Skills grid */}
        {tab === "skills" && !skillsLoading && (
          <>
            {skills.length === 0 ? (
              <EmptyState
                icon={<Zap className="w-8 h-8 text-muted-foreground" />}
                title="No skills yet"
                description="Be the first to register an AI skill on 0G Chain."
                cta={{ href: "/app/create", label: "Register a Skill" }}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="skills-grid">
                  {skills.map((skill) => (
                    <SkillCard key={skill.id} skill={skill} />
                  ))}
                </div>
                {skillTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-4 mt-8">
                    <Button variant="outline" size="sm" onClick={() => setSkillPage(p => p - 1)} disabled={skillPage === 1 || skillsFetching}>
                      ← Previous
                    </Button>
                    <span className="text-sm text-muted-foreground">Page {skillPage} of {skillTotalPages} · {(skillsData?.total ?? 0).toLocaleString()} results</span>
                    <Button variant="outline" size="sm" onClick={() => setSkillPage(p => p + 1)} disabled={!skillsData?.hasMore || skillsFetching}>
                      Next →
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* Bundles grid */}
        {tab === "bundles" && !bundlesLoading && (
          <>
            {bundles.length === 0 ? (
              <EmptyState
                icon={<Layers className="w-8 h-8 text-muted-foreground" />}
                title="No bundles yet"
                description="Bundle skills together into a curated MCP-ready package."
                cta={{ href: "/app/create-bundle", label: "Create a Bundle" }}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" data-testid="bundles-grid">
                  {bundles.map((bundle) => (
                    <BundleCard key={bundle.id} bundle={bundle} />
                  ))}
                </div>
                {bundleTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-4 mt-8">
                    <Button variant="outline" size="sm" onClick={() => setBundlePage(p => p - 1)} disabled={bundlePage === 1 || bundlesFetching}>
                      ← Previous
                    </Button>
                    <span className="text-sm text-muted-foreground">Page {bundlePage} of {bundleTotalPages} · {(bundlesData?.total ?? 0).toLocaleString()} results</span>
                    <Button variant="outline" size="sm" onClick={() => setBundlePage(p => p + 1)} disabled={!bundlesData?.hasMore || bundlesFetching}>
                      Next →
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  description,
  cta,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  cta: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center gap-4">
      {icon}
      <div>
        <div className="font-semibold text-foreground mb-1">{title}</div>
        <div className="text-sm text-muted-foreground max-w-xs">{description}</div>
      </div>
      <Link href={cta.href}>
        <Button variant="outline" size="sm" className="border-primary/30 text-primary hover:bg-primary/10">
          {cta.label}
        </Button>
      </Link>
    </div>
  );
}
