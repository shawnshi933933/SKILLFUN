/**
 * Admin Tag Manager
 * Route: /app/admin/tags
 *
 * Deployer-wallet gated. Lists every unique tag across ALL Skills and Bundles
 * (no status or pagination limit) with item counts. Allows multi-select → merge
 * into a single canonical name, executed inside a DB transaction.
 */

import { useState, useMemo, useCallback } from "react";
import { Link } from "wouter";
import { useAccount } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useEip712Sign } from "@/hooks/use-eip712";
import { adminApi } from "@/lib/api";
import {
  Tag, Loader2, Shield, Search, ArrowRight, AlertTriangle, RefreshCw, X,
} from "lucide-react";

interface TagStat {
  tag: string;
  skillCount: number;
  bundleCount: number;
  total: number;
}

export default function AdminTagManager({ embedded = false }: { embedded?: boolean }) {
  const { isConnected } = useAccount();
  const { toast } = useToast();
  const sign = useEip712Sign();

  // ── Tag data (loaded on demand — requires admin sig) ───────────────────────
  const [tags, setTags] = useState<TagStat[] | null>(null);
  const [loadingTags, setLoadingTags] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // ── Merge state ────────────────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targetName, setTargetName] = useState("");
  const [merging, setMerging] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // ── Load tags (requires fresh EIP-712 sig) ─────────────────────────────────
  const fetchTags = useCallback(async () => {
    setLoadingTags(true);
    setLoadError(null);
    try {
      const sigHeader = await sign("admin:list-tags");
      const { tags: fetched } = await adminApi.listTags(sigHeader);
      setTags(fetched);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load tags";
      setLoadError(msg);
    } finally {
      setLoadingTags(false);
    }
  }, [sign]);

  // ── Filtered view ──────────────────────────────────────────────────────────
  const filteredTags = useMemo(() => {
    if (!tags) return [];
    if (!search.trim()) return tags;
    const q = search.toLowerCase();
    return tags.filter(t => t.tag.toLowerCase().includes(q));
  }, [tags, search]);

  // ── Preview: which items will be affected ──────────────────────────────────
  // We rely on the server-aggregated counts rather than re-fetching all rows.
  // Preview shows the sum of counts for every selected tag (may double-count
  // items that have multiple selected tags, but that's a conservative overcount
  // the user can accept).
  const preview = useMemo(() => {
    if (selected.size === 0 || !tags) return { skills: 0, bundles: 0 };
    let skills = 0;
    let bundles = 0;
    for (const stat of tags) {
      if (selected.has(stat.tag)) {
        skills += stat.skillCount;
        bundles += stat.bundleCount;
      }
    }
    return { skills, bundles };
  }, [selected, tags]);

  // ── Interactions ───────────────────────────────────────────────────────────
  const toggleTag = useCallback((tag: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag); else next.add(tag);
      return next;
    });
    setShowConfirm(false);
  }, []);

  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setTargetName("");
    setShowConfirm(false);
  }, []);

  const handleMerge = useCallback(async () => {
    if (!showConfirm) {
      setShowConfirm(true);
      return;
    }
    setMerging(true);
    try {
      const sigHeader = await sign("admin:tag-merge");
      const { updatedSkills, updatedBundles } = await adminApi.mergeTags(
        Array.from(selected),
        targetName.trim(),
        sigHeader,
      );
      toast({
        title: "Tags merged",
        description: `Updated ${updatedSkills} skill${updatedSkills !== 1 ? "s" : ""} and ${updatedBundles} bundle${updatedBundles !== 1 ? "s" : ""}.`,
      });
      clearSelection();
      // Reload the tag list
      await fetchTags();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Merge failed";
      toast({ title: "Error", description: msg, variant: "destructive" });
      setShowConfirm(false);
    } finally {
      setMerging(false);
    }
  }, [showConfirm, selected, targetName, sign, toast, clearSelection, fetchTags]);

  const canMerge = selected.size > 0 && targetName.trim().length > 0 && !merging;
  const totalAffected = preview.skills + preview.bundles;

  // ── Gate: wallet not connected ─────────────────────────────────────────────
  if (!isConnected) {
    return (
      <div className={embedded ? "text-foreground" : "min-h-screen bg-background text-foreground"}>
        {!embedded && <Navbar />}
        <div className={`max-w-2xl mx-auto px-4 text-center ${embedded ? "py-16" : "pt-32"}`}>
          <Tag className="w-12 h-12 text-muted-foreground mx-auto mb-4 opacity-40" />
          <h1 className="text-2xl font-semibold mb-2">Tag Manager</h1>
          <p className="text-muted-foreground mb-8">
            Connect the Oracle owner or an operator wallet to manage tags.
          </p>
          <div className="flex justify-center">
            <ConnectButton />
          </div>
        </div>
      </div>
    );
  }

  // ── Main UI ────────────────────────────────────────────────────────────────
  return (
    <div className={embedded ? "text-foreground" : "min-h-screen bg-background text-foreground"}>
      {!embedded && <Navbar />}
      <div className={`max-w-4xl mx-auto px-4 ${embedded ? "py-4" : "pt-10 pb-20"}`}>

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Tag className="w-5 h-5 text-purple-400" />
              <h1 className="text-2xl font-semibold">Tag Manager</h1>
            </div>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span>Select tags to merge them into one canonical name.</span>
              <span>·</span>
              <Link href={embedded ? "/app/admin?tab=claims" : "/app/admin/claims"}>
                <span className="text-purple-400 hover:text-purple-300 cursor-pointer transition-colors">
                  Claims Review →
                </span>
              </Link>
            </div>
          </div>
          <Button
            onClick={fetchTags}
            disabled={loadingTags}
            className="bg-purple-600 hover:bg-purple-500 text-white shrink-0"
          >
            {loadingTags
              ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
              : <RefreshCw className="w-4 h-4 mr-2" />
            }
            {tags === null ? "Load tags" : "Refresh"}
          </Button>
        </div>

        {/* Error */}
        {loadError && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/5 p-4 mb-6">
            <AlertTriangle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-red-400">Error loading tags</p>
              <p className="text-sm text-muted-foreground mt-0.5">{loadError}</p>
              <p className="text-xs text-muted-foreground mt-1">
                Connect the Oracle owner or an operator wallet to access this page.
              </p>
            </div>
          </div>
        )}

        {/* Not yet loaded */}
        {tags === null && !loadingTags && !loadError && (
          <div className="text-center py-24 text-muted-foreground">
            <Tag className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Click "Load tags" to fetch the full tag inventory.</p>
          </div>
        )}

        {/* Loading */}
        {loadingTags && (
          <div className="text-center py-24 text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin mx-auto mb-3 opacity-40" />
            <p className="text-sm">Loading…</p>
          </div>
        )}

        {/* Loaded */}
        {tags !== null && !loadingTags && (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-6 items-start">

            {/* ── Left: tag list ───────────────────────────────────────────── */}
            <div className="space-y-3">
              {/* Search */}
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                <Input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search tags…"
                  className="pl-9 bg-background border-border"
                />
              </div>

              {tags.length === 0 ? (
                <div className="text-center py-16 text-muted-foreground">
                  <Tag className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">No tags found across any Skills or Bundles.</p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs text-muted-foreground">
                      {tags.length} unique tag{tags.length !== 1 ? "s" : ""}
                      {search.trim() && filteredTags.length !== tags.length
                        && ` · ${filteredTags.length} matching`}
                    </span>
                    {selected.size > 0 && (
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                      >
                        <X className="w-3 h-3" /> Clear selection
                      </button>
                    )}
                  </div>

                  {filteredTags.length === 0 && search.trim() ? (
                    <p className="text-center py-10 text-sm text-muted-foreground">
                      No tags match "{search}"
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {filteredTags.map(({ tag, skillCount, bundleCount, total }) => {
                        const isSelected = selected.has(tag);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => toggleTag(tag)}
                            className={[
                              "w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition-colors",
                              isSelected
                                ? "border-purple-500/60 bg-purple-500/10"
                                : "border-border bg-card hover:bg-muted/40",
                            ].join(" ")}
                          >
                            {/* Checkbox */}
                            <div className={[
                              "w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors",
                              isSelected
                                ? "bg-purple-500 border-purple-500"
                                : "border-muted-foreground/40 bg-background",
                            ].join(" ")}>
                              {isSelected && (
                                <svg className="w-3 h-3 text-white" viewBox="0 0 12 12" fill="none">
                                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.8"
                                    strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </div>

                            <span className="flex-1 text-sm font-medium">{tag}</span>

                            <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
                              {skillCount > 0 && (
                                <span>{skillCount} skill{skillCount !== 1 ? "s" : ""}</span>
                              )}
                              {skillCount > 0 && bundleCount > 0 && <span>·</span>}
                              {bundleCount > 0 && (
                                <span>{bundleCount} bundle{bundleCount !== 1 ? "s" : ""}</span>
                              )}
                              <Badge
                                variant="outline"
                                className="text-xs px-1.5 py-0 h-5 border-border text-muted-foreground tabular-nums"
                              >
                                {total}
                              </Badge>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* ── Right: merge panel ───────────────────────────────────────── */}
            <div className="sticky top-4">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-purple-400" />
                  <span className="font-semibold text-sm">Merge & Rename</span>
                  {selected.size > 0 && (
                    <Badge className="ml-auto bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs">
                      {selected.size} selected
                    </Badge>
                  )}
                </div>

                {selected.size === 0 ? (
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Check one or more tags on the left. They will all be replaced by the new
                    name you provide here — across every Skill and Bundle.
                  </p>
                ) : (
                  <>
                    {/* Selected chips */}
                    <div>
                      <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-2">
                        Selected tags
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(selected).map(t => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => toggleTag(t)}
                            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-xs hover:bg-purple-500/25 transition-colors"
                          >
                            {t}
                            <X className="w-2.5 h-2.5 text-purple-400/60 ml-0.5" />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <ArrowRight className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                      <span>will all become</span>
                    </div>

                    {/* Target name */}
                    <div>
                      <label className="text-xs text-muted-foreground mb-1.5 block">
                        New canonical name
                      </label>
                      <Input
                        value={targetName}
                        onChange={e => { setTargetName(e.target.value); setShowConfirm(false); }}
                        placeholder="e.g. defi"
                        className="bg-background border-border text-sm"
                      />
                    </div>

                    {/* Preview */}
                    {targetName.trim() && (
                      <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs space-y-0.5">
                        <p className="font-medium text-foreground/80">Will update up to</p>
                        <p className="text-muted-foreground">
                          {preview.skills} skill{preview.skills !== 1 ? "s" : ""}
                          {" · "}
                          {preview.bundles} bundle{preview.bundles !== 1 ? "s" : ""}
                        </p>
                      </div>
                    )}

                    {/* Confirmation warning */}
                    {showConfirm && (
                      <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                        <p className="text-xs text-amber-400 leading-relaxed">
                          Permanently renames{" "}
                          <strong>{Array.from(selected).join(", ")}</strong>
                          {" → "}
                          <strong>"{targetName.trim()}"</strong>
                          {totalAffected > 0 && ` across up to ${totalAffected} item${totalAffected !== 1 ? "s" : ""}`}.
                          Click again to confirm.
                        </p>
                      </div>
                    )}

                    {/* Action button */}
                    <Button
                      onClick={handleMerge}
                      disabled={!canMerge}
                      className={[
                        "w-full text-white",
                        showConfirm
                          ? "bg-amber-600 hover:bg-amber-500"
                          : "bg-purple-600 hover:bg-purple-500",
                      ].join(" ")}
                    >
                      {merging
                        ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                        : <Tag className="w-4 h-4 mr-2" />
                      }
                      {merging ? "Merging…" : showConfirm ? "Confirm Merge" : "Merge & Rename"}
                    </Button>

                    <button
                      type="button"
                      onClick={clearSelection}
                      className="w-full text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Clear selection
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
