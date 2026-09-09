import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import {
  AlertTriangle, Ban, Beaker, CheckCircle2, Download, Eye, EyeOff, Loader2, Pause, Play, RefreshCw, Server, Terminal
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEip712Sign } from "@/hooks/use-eip712";
import { useToast } from "@/hooks/use-toast";
import { rankedMintApi, type RankedMintOverview, type RankedMintRunDetail } from "@/lib/api";

const short = (value: string | null) => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "Not available";
const HIDDEN_RUNS_STORAGE_KEY = "skillfun:ranked-mint:hidden-runs";

function loadHiddenRunIds(): string[] {
  try {
    const stored = JSON.parse(window.localStorage.getItem(HIDDEN_RUNS_STORAGE_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function formatW0G(wei: string | null) {
  if (!wei) return "0.00";
  try {
    return (Number(wei) / 1e18).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  } catch {
    return "0.00";
  }
}

function toWei(value: string): string {
  if (!value) return "0";
  const [int = "0", frac = ""] = value.split(".");
  const paddedFrac = (frac + "0".repeat(18)).slice(0, 18);
  try {
    return BigInt(int + paddedFrac).toString();
  } catch {
    return "0";
  }
}

function StatusBadge({ status, className = "" }: { status: string, className?: string }) {
  let colors = "border-border bg-muted text-muted-foreground";
  switch (status) {
    case "completed":
    case "minted":
      colors = "border-emerald-500/30 bg-emerald-500/10 text-emerald-600";
      break;
    case "running":
    case "staged":
    case "checking":
    case "dry_running":
      colors = "border-blue-500/30 bg-blue-500/10 text-blue-600";
      break;
    case "failed":
      colors = "border-red-500/30 bg-red-500/10 text-red-600";
      break;
    case "paused":
    case "skipped":
      colors = "border-amber-500/30 bg-amber-500/10 text-amber-600";
      break;
  }
  return <Badge className={`border uppercase text-[10px] font-semibold tracking-wider ${colors} ${className}`}>{status}</Badge>;
}

function Metric({ label, value, sub, tone = "primary" }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "primary" | "amber" | "emerald" | "slate" }) {
  const colors = {
    primary: "border-primary/20 bg-primary/5 text-primary",
    amber: "border-amber-500/30 bg-amber-500/5 text-amber-500",
    emerald: "border-emerald-500/30 bg-emerald-500/5 text-emerald-500",
    slate: "border-border bg-card text-foreground",
  };
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${colors[tone]}`}>
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
      <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-foreground">{value}</div>
      {sub && <div className="mt-1 text-xs text-muted-foreground font-medium">{sub}</div>}
    </div>
  );
}

export default function AdminRankedMint() {
  const { address, isConnected } = useAccount();
  const sign = useEip712Sign();
  const { toast } = useToast();
  
  const [overview, setOverview] = useState<RankedMintOverview | null>(null);
  const [loading, setLoading] = useState(false);
  
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runDetail, setRunDetail] = useState<RankedMintRunDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  
  const [newRunOpen, setNewRunOpen] = useState(false);
  const [newLimit, setNewLimit] = useState<number>(10);
  const [newBudget, setNewBudget] = useState<string>("100");
  const [batchSize, setBatchSize] = useState<number>(10);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [hiddenRunIds, setHiddenRunIds] = useState<string[]>(loadHiddenRunIds);
  const [showHiddenRuns, setShowHiddenRuns] = useState(false);
  const authorizationWalletRef = useRef<string | null>(null);

  const updateHiddenRunIds = useCallback((next: string[]) => {
    setHiddenRunIds(next);
    window.localStorage.setItem(HIDDEN_RUNS_STORAGE_KEY, JSON.stringify(next));
  }, []);

  useEffect(() => {
    if (!isConnected || !address) {
      authorizationWalletRef.current = null;
      setSessionReady(false);
      return;
    }
    const wallet = address.toLowerCase();
    if (authorizationWalletRef.current === wallet) return;
    authorizationWalletRef.current = wallet;
    let cancelled = false;
    setSessionLoading(true);
    void (async () => {
      try {
        const existing = await rankedMintApi.sessionStatus();
        if (existing.authorized && existing.walletAddress?.toLowerCase() === wallet) {
          if (!cancelled) setSessionReady(true);
          return;
        }
        const sig = await sign("admin:ranked-mint-session");
        await rankedMintApi.authorizeSession(sig);
        if (!cancelled) setSessionReady(true);
      } catch (error) {
        authorizationWalletRef.current = null;
        if (!cancelled) toast({ title: "Ranked Mint authorization failed", description: String(error), variant: "destructive" });
      } finally {
        if (!cancelled) setSessionLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [address, isConnected, sign, toast]);

  const loadOverview = useCallback(async () => {
    if (!sessionReady) return;
    setLoading(true);
    try {
      const data = await rankedMintApi.overview();
      setOverview(data);
      if (data.runs.length > 0 && !selectedRunId) {
        setSelectedRunId(data.runs[0].id);
      }
    } catch (err) {
      toast({ title: "Failed to load ranked mint overview", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [sessionReady, toast]);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  const loadRunDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    try {
      const data = await rankedMintApi.getRun(id);
      setRunDetail(data.run);
    } catch (err) {
      toast({ title: "Failed to load run details", variant: "destructive" });
    } finally {
      setDetailLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (selectedRunId) loadRunDetail(selectedRunId);
  }, [selectedRunId, loadRunDetail]);

  useEffect(() => {
    if (!selectedRunId || !runDetail || !["pending", "dry_running", "running"].includes(runDetail.status)) return;
    const timer = window.setInterval(() => {
      void loadRunDetail(selectedRunId);
      void loadOverview();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [selectedRunId, runDetail?.status, loadRunDetail, loadOverview]);

  const handleCreateRun = async () => {
    try {
      setActionLoading("create");
      const wei = toWei(newBudget);
      const data = await rankedMintApi.createRun(newLimit, wei);
      toast({ title: "Import run created" });
      setNewRunOpen(false);
      await loadOverview();
      setSelectedRunId(data.run.id);
    } catch (err) {
      toast({ title: "Failed to create run", description: String(err), variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAction = async (action: "dryRun" | "recoverDryRun" | "startSample" | "continueRun" | "pauseRun" | "retryRun" | "reconcileRun") => {
    if (!selectedRunId) return;
    try {
      setActionLoading(action);
      const data = action === "continueRun"
        ? await rankedMintApi.continueRun(selectedRunId, batchSize)
        : await rankedMintApi[action](selectedRunId);
      setRunDetail(data.run);
      toast({ title: "Action executed" });
      loadOverview();
    } catch (err) {
      toast({ title: "Action failed", description: String(err), variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDownload = async () => {
    if (!selectedRunId) return;
    try {
      setActionLoading("download");
      const blob = await rankedMintApi.downloadReport(selectedRunId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `ranked-mint-${selectedRunId}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast({ title: "Report download failed", description: String(err), variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRetryCandidate = async (candidateId: string) => {
    if (!selectedRunId) return;
    try {
      setActionLoading(candidateId);
      const data = await rankedMintApi.retryCandidate(selectedRunId, candidateId);
      setRunDetail(data.run);
      toast({ title: "Candidate rechecked" });
      void loadOverview();
    } catch (err) {
      toast({ title: "Candidate retry failed", description: String(err), variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  const handleFutureExclusion = async (
    candidate: RankedMintRunDetail["candidates"][number],
    excluded: boolean,
  ) => {
    if (!selectedRunId) return;
    if (excluded && !window.confirm(
      `Ignore this exact Skill in future Runs?\n\n${candidate.sourceIdentity}\n\nThis can be undone from this row.`,
    )) return;
    const actionKey = `exclude:${candidate.id}`;
    try {
      setActionLoading(actionKey);
      const data = await rankedMintApi.setCandidateFutureExclusion(selectedRunId, candidate.id, excluded);
      setRunDetail(data.run);
      toast({ title: excluded ? "Candidate ignored in future Runs" : "Candidate allowed in future Runs" });
    } catch (err) {
      toast({ title: "Could not update future Run setting", description: String(err), variant: "destructive" });
    } finally {
      setActionLoading(null);
    }
  };

  const handleRunVisibility = (runId: string, hidden: boolean) => {
    const next = hidden
      ? Array.from(new Set([...hiddenRunIds, runId]))
      : hiddenRunIds.filter(id => id !== runId);
    updateHiddenRunIds(next);
    if (hidden && selectedRunId === runId) {
      const nextVisible = overview?.runs.find(run => run.id !== runId && !next.includes(run.id));
      setSelectedRunId(nextVisible?.id ?? null);
      if (!nextVisible) setRunDetail(null);
    }
  };

  if ((sessionLoading || loading) && !overview) {
    return <div className="py-20 flex justify-center"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  }

  if (!overview) {
    return <div className="py-10 text-center text-muted-foreground">Unable to load Ranked Mint module.</div>;
  }

  return (
    <div className="space-y-6 mt-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric 
          label="Signer Status" 
          tone={overview.signer.configured ? "slate" : "amber"} 
          value={overview.signer.configured ? <div className="flex items-center gap-2 text-emerald-500"><CheckCircle2 className="w-6 h-6"/> Ready</div> : "Missing"} 
          sub={overview.signer.address ? short(overview.signer.address) : "Configure in server env"} 
        />
        <Metric 
          label="0G Balance" 
          tone="slate" 
          value={formatW0G(overview.signer.balance0G)} 
          sub="W0G available for gas" 
        />
        <Metric 
          label="Total Budget" 
          tone="slate" 
          value={<span className="text-lg leading-none">{formatW0G(overview.budget.spentW0G)}<span className="text-muted-foreground font-normal"> / {formatW0G(overview.budget.limitW0G)}</span></span>} 
          sub="W0G cumulative limit" 
        />
        
        <div 
          className="rounded-xl border border-dashed flex items-center justify-center p-4 bg-muted/10 hover:bg-muted/30 hover:border-primary/50 transition-all cursor-pointer group shadow-sm" 
          onClick={() => setNewRunOpen(true)}
        >
          <div className="text-center group-hover:scale-105 transition-transform">
            <div className="mx-auto bg-primary text-primary-foreground w-10 h-10 rounded-full flex items-center justify-center mb-2 shadow-md">
              <Play className="w-5 h-5 ml-1" />
            </div>
            <p className="text-sm font-medium text-foreground">New Import Run</p>
          </div>
        </div>
      </div>

      {!overview.execution.enabled && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><strong>Dry Run only.</strong> {overview.execution.detail}</div>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-6 h-[700px]">
        {/* Sidebar */}
        <div className="w-full lg:w-72 xl:w-80 border rounded-xl bg-card overflow-hidden flex flex-col shadow-sm">
          <div className="px-4 py-3 border-b bg-muted/20 flex justify-between items-center backdrop-blur-sm">
            <span className="font-semibold text-sm tracking-tight">Run History</span>
            <div className="flex items-center gap-1">
              {hiddenRunIds.length > 0 && (
                <Button
                  variant={showHiddenRuns ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 gap-1 px-2 text-[10px]"
                  onClick={() => setShowHiddenRuns(current => !current)}
                  title={showHiddenRuns ? "Hide archived runs" : "Show hidden runs"}
                >
                  {showHiddenRuns ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {hiddenRunIds.length}
                </Button>
              )}
              <Button variant="ghost" size="icon" className="h-7 w-7 rounded-full" onClick={loadOverview} disabled={loading}>
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
          <div className="overflow-y-auto flex-1 p-3 space-y-2 bg-muted/5">
            {overview.runs.filter(run => showHiddenRuns || !hiddenRunIds.includes(run.id)).length === 0 && (
              <p className="text-center text-xs text-muted-foreground py-8">No import runs yet.</p>
            )}
            {overview.runs.filter(run => showHiddenRuns || !hiddenRunIds.includes(run.id)).map(run => {
              const total = run.minted + run.failed + run.skipped;
              const progress = run.target > 0 ? (total / run.target) * 100 : 100;
              const isHidden = hiddenRunIds.includes(run.id);
              return (
                <div
                  key={run.id} 
                  onClick={() => setSelectedRunId(run.id)} 
                  onKeyDown={event => {
                    if (event.key === "Enter" || event.key === " ") setSelectedRunId(run.id);
                  }}
                  role="button"
                  tabIndex={0}
                  className={`w-full text-left p-3 rounded-lg border transition-all ${
                    selectedRunId === run.id 
                      ? "bg-background border-primary shadow-sm ring-1 ring-primary/20" 
                      : "bg-card hover:bg-muted/60 border-border/60 hover:border-border"
                  } ${isHidden ? "opacity-60" : ""}`}
                >
                  <div className="flex justify-between items-start mb-1.5">
                    <span className="font-mono text-xs font-semibold">{short(run.id)}</span>
                    <div className="flex items-center gap-1">
                      <StatusBadge status={run.status} className="px-1.5 py-0 border-none bg-transparent" />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 rounded-full text-muted-foreground hover:text-foreground"
                        title={isHidden ? "Restore run to history" : "Hide run from history"}
                        onClick={event => {
                          event.stopPropagation();
                          handleRunVisibility(run.id, !isHidden);
                        }}
                      >
                        {isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex justify-between font-medium">
                    <span>{run.target} new / {run.limit} requested</span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                  <Progress value={progress} className="h-1.5 mt-2 bg-muted-foreground/10" />
                </div>
              );
            })}
          </div>
        </div>

        {/* Main Detail */}
        <div className="flex-1 border rounded-xl bg-card flex flex-col overflow-hidden relative shadow-sm">
          {detailLoading && !runDetail && (
            <div className="absolute inset-0 z-10 bg-background/50 backdrop-blur-sm flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          )}
          
          {runDetail ? (
            <>
              {/* Header */}
              <div className="px-6 py-5 border-b flex flex-wrap gap-4 justify-between items-center bg-muted/10">
                <div>
                  <div className="flex items-center gap-3 mb-1">
                    <h2 className="text-xl font-semibold font-mono tracking-tight">{runDetail.id}</h2>
                    <StatusBadge status={runDetail.status} className="px-2 py-0.5 shadow-sm" />
                  </div>
                  <p className="text-xs text-muted-foreground font-medium">
                    Source: <span className="text-foreground">{runDetail.source}</span> · Started: {new Date(runDetail.createdAt).toLocaleString()}
                  </p>
                   {runDetail.dryRunRecoverable && (
                     <p className="mt-2 max-w-2xl text-xs font-medium text-red-600">
                       This dry run has no active lease and is no longer making progress. Recover it to continue from the unfinished candidate.
                     </p>
                   )}
                   {runDetail.error && <p className="mt-2 max-w-2xl text-xs font-medium text-amber-600">{runDetail.error}</p>}
                </div>
                
                <div className="flex gap-2 items-center">
                  {runDetail.status === "pending" && (
                    <Button onClick={() => handleAction("dryRun")} disabled={!!actionLoading} size="sm" className="shadow-sm">
                      {actionLoading === "dryRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Beaker className="w-4 h-4 mr-2"/>} Dry Run
                    </Button>
                  )}
                  {runDetail.status === "dry_running" && runDetail.dryRunRecoverable && (
                    <Button onClick={() => handleAction("recoverDryRun")} disabled={!!actionLoading} size="sm" variant="destructive" className="shadow-sm">
                      {actionLoading === "recoverDryRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2"/>} Recover Dry Run
                    </Button>
                  )}
                  {runDetail.status === "ready" && (
                    <Button onClick={() => handleAction("startSample")} disabled={!!actionLoading || !overview.execution.enabled} size="sm" className="shadow-sm">
                      {actionLoading === "startSample" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Beaker className="w-4 h-4 mr-2"/>} Mint 1 Sample
                    </Button>
                  )}
                  {runDetail.status === "paused" && (
                    <>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={batchSize}
                      onChange={event => setBatchSize(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
                      className="h-9 w-20 font-mono"
                      aria-label="Batch size"
                    />
                    <Button onClick={() => handleAction("continueRun")} disabled={!!actionLoading || !overview.execution.enabled} size="sm" className="shadow-sm">
                      {actionLoading === "continueRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2 fill-current"/>} Continue
                    </Button>
                    </>
                  )}
                  {runDetail.status === "running" && (
                    <Button onClick={() => handleAction("pauseRun")} disabled={!!actionLoading} size="sm" variant="outline" className="bg-background">
                      {actionLoading === "pauseRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Pause className="w-4 h-4 mr-2 fill-current"/>} Pause
                    </Button>
                  )}
                  {runDetail.status === "failed" && (
                    <Button onClick={() => handleAction("retryRun")} disabled={!!actionLoading} size="sm" variant="outline" className="bg-background">
                      {actionLoading === "retryRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2"/>} Retry
                    </Button>
                  )}
                  {["paused", "failed", "ready"].includes(runDetail.status) && (
                    <Button onClick={() => handleAction("reconcileRun")} disabled={!!actionLoading} size="sm" variant="outline" className="bg-background">
                      {actionLoading === "reconcileRun" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2"/>} Reconcile
                    </Button>
                  )}
                  
                  <div className="w-px h-6 bg-border mx-1" />
                  
                  <Button variant="outline" size="sm" className="px-2.5 bg-background" onClick={() => loadRunDetail(runDetail.id)} disabled={detailLoading}>
                    <RefreshCw className={`w-4 h-4 ${detailLoading ? "animate-spin" : ""}`} />
                  </Button>
                  <Button variant="outline" size="sm" className="px-2.5 bg-background" onClick={handleDownload} disabled={actionLoading === "download"}>
                    {actionLoading === "download" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  </Button>
                </div>
              </div>

              {/* Stats Row */}
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4 p-5 border-b bg-background">
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wider font-semibold mb-2">Progress</p>
                  <p className="font-semibold text-xl tabular-nums">
                    {runDetail.minted + runDetail.failed + runDetail.skipped} <span className="text-muted-foreground text-sm font-medium">/ {runDetail.target}</span>
                  </p>
                  <Progress value={runDetail.target > 0 ? ((runDetail.minted + runDetail.failed + runDetail.skipped) / runDetail.target) * 100 : 100} className="h-1.5 mt-2 bg-muted" />
                  {runDetail.target !== runDetail.limit && (
                    <p className="mt-1 text-[10px] text-muted-foreground">{runDetail.target} new candidates from {runDetail.limit} requested</p>
                  )}
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wider font-semibold mb-2">Reserved / Remaining</p>
                  <p className="font-semibold text-lg tabular-nums">
                    {formatW0G(runDetail.reservedW0G)} <span className="text-muted-foreground text-xs font-medium">/ {formatW0G(runDetail.remainingW0G)}</span>
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wider font-semibold mb-2">Staged</p>
                  <p className="font-semibold text-xl tabular-nums">{runDetail.staged} <span className="text-muted-foreground text-sm font-medium">ready</span></p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wider font-semibold mb-2">Minted</p>
                  <p className="font-semibold text-xl tabular-nums text-emerald-500">{runDetail.minted} <span className="text-muted-foreground text-sm font-medium">nfts</span></p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs uppercase tracking-wider font-semibold mb-2">Budget Spent</p>
                  <p className="font-semibold text-xl tabular-nums">
                    {formatW0G(runDetail.spentW0G)} <span className="text-muted-foreground text-sm font-medium">/ {formatW0G(runDetail.budgetLimitW0G)}</span>
                  </p>
                </div>
              </div>

              {/* Data Tabs */}
              <Tabs defaultValue="candidates" className="flex-1 flex flex-col overflow-hidden">
                <TabsList className="px-5 py-2 w-full justify-start rounded-none border-b bg-muted/10 h-auto gap-4">
                  <TabsTrigger value="candidates" className="data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-md px-4 py-1.5 text-xs font-semibold uppercase tracking-wider">
                    Candidates ({runDetail.candidates?.length || 0})
                  </TabsTrigger>
                  <TabsTrigger value="events" className="data-[state=active]:bg-background data-[state=active]:shadow-sm rounded-md px-4 py-1.5 text-xs font-semibold uppercase tracking-wider">
                    Event Log
                  </TabsTrigger>
                </TabsList>
                
                <TabsContent value="candidates" className="flex-1 overflow-auto p-0 m-0 bg-background relative">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-muted-foreground bg-muted/30 sticky top-0 backdrop-blur-md z-10 shadow-sm">
                      <tr>
                        <th className="px-5 py-3 font-semibold uppercase tracking-wider">Rank</th>
                        <th className="px-5 py-3 font-semibold uppercase tracking-wider">Skill</th>
                        <th className="px-5 py-3 font-semibold uppercase tracking-wider">Status</th>
                        <th className="px-5 py-3 font-semibold uppercase tracking-wider">AI Analysis</th>
                        <th className="px-5 py-3 font-semibold uppercase tracking-wider">On-chain</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {runDetail.candidates?.map((c, i) => (
                        <tr key={i} className="hover:bg-muted/10 transition-colors group">
                          <td className="px-5 py-3 font-mono text-xs font-medium">{c.rank}</td>
                          <td className="px-5 py-3">
                            <div className="font-semibold text-foreground">{c.skillName}</div>
                            <div className="text-xs text-muted-foreground max-w-[240px] truncate" title={c.repoUrl}>{c.repoUrl}</div>
                            {c.licenseUrl ? (
                              <a
                                href={c.licenseUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1 block text-[10px] font-medium text-primary hover:underline"
                              >
                                {c.license} · license source
                              </a>
                            ) : (
                              <div className="mt-1 text-[10px] text-muted-foreground">License: {c.license}</div>
                            )}
                            {c.license && (
                              <div className="mt-1 text-[10px] font-medium text-amber-600">
                                Advisory only · does not block Mint
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <StatusBadge status={c.status} className="mb-1 block w-fit shadow-sm" />
                            {c.reason && <div className={`text-[10px] font-medium max-w-[220px] ${["uploading", "minting"].includes(c.status) || c.reason.startsWith("License warning:") ? "text-amber-600" : "text-destructive/80"}`} title={c.reason}>{c.reason}</div>}
                            {["uploading", "minting"].includes(c.status) && (
                              <div className="mt-1 text-[10px] font-semibold text-amber-600">Awaiting reconciliation — do not retry</div>
                            )}
                            {(c.status === "skipped" || c.status === "failed") && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="mt-1 h-6 px-2 text-[10px]"
                                disabled={actionLoading === c.id}
                                onClick={() => void handleRetryCandidate(c.id)}
                              >
                                {actionLoading === c.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}
                                Recheck
                              </Button>
                            )}
                            {((c.status === "skipped" || c.status === "failed") || c.excludeFutureRuns) && (
                              <div className="mt-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className={`h-6 px-2 text-[10px] ${c.excludeFutureRuns ? "text-amber-700" : "text-muted-foreground"}`}
                                  disabled={actionLoading === `exclude:${c.id}`}
                                  onClick={() => void handleFutureExclusion(c, !c.excludeFutureRuns)}
                                  title={c.excludeFutureRuns ? "Allow this exact Skill in later Runs" : "Skip this exact Skill in later Runs"}
                                >
                                  {actionLoading === `exclude:${c.id}` ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Ban className="mr-1 h-3 w-3" />}
                                  {c.excludeFutureRuns ? "Ignored · Undo" : "Ignore future"}
                                </Button>
                              </div>
                            )}
                            {c.excludeFutureRuns && (
                              <div className="mt-1 text-[10px] font-semibold text-amber-700" title={c.sourceIdentity}>
                                Excluded from future Runs
                                {c.excludedAt && ` · ${new Date(c.excludedAt).toLocaleString()}`}
                                {c.excludedBy && ` · ${short(c.excludedBy)}`}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3">
                            <Badge variant="outline" className="text-[10px] font-medium bg-background">{c.aiStatus}</Badge>
                          </td>
                          <td className="px-5 py-3 font-mono text-[11px]">
                            {c.tokenId && <div className="text-emerald-500 font-semibold mb-0.5 flex items-center gap-1"><CheckCircle2 className="w-3 h-3" />#{c.tokenId}</div>}
                            {c.txHash ? (
                              <a href={`https://explorer.0g.ai/tx/${c.txHash}`} target="_blank" rel="noreferrer" className="text-primary hover:underline hover:text-primary/80 transition-colors block mt-0.5">
                                {short(c.txHash)}
                              </a>
                            ) : (
                              <span className="text-muted-foreground/50 block mt-0.5">-</span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {(!runDetail.candidates || runDetail.candidates.length === 0) && (
                        <tr>
                          <td colSpan={5} className="px-5 py-16 text-center text-muted-foreground text-sm">
                            <div className="flex flex-col items-center justify-center">
                              <Server className="w-8 h-8 mb-3 opacity-20" />
                              No candidates staged yet. Run a dry run to populate data.
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </TabsContent>
                
                <TabsContent value="events" className="flex-1 overflow-auto p-5 m-0 bg-[#0c0c0c] text-[#4AF626] font-mono text-[12px] leading-relaxed">
                  {runDetail.events?.length > 0 ? (
                    <div className="space-y-2">
                      {runDetail.events.map((e, i) => (
                        <div key={i} className="flex gap-4 hover:bg-white/5 p-1 rounded transition-colors -mx-1">
                          <span className="opacity-50 shrink-0 select-none">[{new Date(e.at).toISOString().split('T')[1].replace('Z', '')}]</span>
                          <span className="font-bold shrink-0 text-white w-28 truncate">{e.label}</span>
                          <span className="opacity-90 break-words">{e.detail}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="opacity-40 flex items-center justify-center h-full">
                      <Terminal className="w-6 h-6 mr-2" /> Waiting for events...
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-8 bg-muted/5">
              <Server className="w-16 h-16 mb-5 opacity-10" />
              <p className="font-medium text-lg text-foreground/50 tracking-tight">Select a run</p>
              <p className="text-sm mt-1">View candidates and execution logs</p>
            </div>
          )}
        </div>
      </div>

      <Dialog open={newRunOpen} onOpenChange={setNewRunOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Configure Ranked Import</DialogTitle>
          </DialogHeader>
          <div className="space-y-5 py-4">
            <div className="space-y-2.5">
              <Label className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Target Import Limit</Label>
              <Input 
                type="number" 
                value={newLimit} 
                onChange={e => setNewLimit(Number(e.target.value))} 
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground font-medium">Maximum number of skills to import from top ranks.</p>
            </div>
            <div className="space-y-2.5">
              <Label className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Budget (W0G)</Label>
              <Input 
                type="text" 
                value={newBudget} 
                onChange={e => setNewBudget(e.target.value)} 
                className="font-mono"
                placeholder="100.0"
              />
              <p className="text-[11px] text-muted-foreground font-medium">Configurable run budget. This is no longer capped at 10 W0G.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewRunOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateRun} disabled={actionLoading === "create"}>
              {actionLoading === "create" ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
              Create Run
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}