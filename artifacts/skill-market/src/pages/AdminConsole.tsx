import { useCallback, useState } from "react";
import { useAccount } from "wagmi";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  Activity, BrainCircuit, CheckCircle2, Database, Loader2, RefreshCw,
  Shield, ShieldCheck, Tag, Terminal, TriangleAlert, UsersRound, Wrench,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import AdminClaims from "@/pages/AdminClaims";
import AdminTagManager from "@/pages/AdminTagManager";
import AdminGovernance from "@/pages/AdminGovernance";
import AdminRankedMint from "@/pages/AdminRankedMint";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useEip712Sign } from "@/hooks/use-eip712";
import { adminApi, type AdminOverview, type DbSkill } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";

const short = (value: string | null) => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "Not available";

const roleLabel: Record<AdminOverview["role"], string> = {
  oracle_owner: "Oracle owner",
  skill_nft_owner: "SkillNFT owner",
  platform_admin: "Platform admin",
  oracle_operator: "Oracle operator",
  read_only: "Read-only",
};

function Metric({ label, value, tone = "primary" }: { label: string; value: string | number; tone?: "primary" | "amber" | "emerald" }) {
  const colors = {
    primary: "border-primary/20 bg-primary/5 text-primary",
    amber: "border-amber-500/30 bg-amber-500/5 text-amber-500",
    emerald: "border-emerald-500/30 bg-emerald-500/5 text-emerald-500",
  };
  return (
    <div className={`rounded-xl border p-4 ${colors[tone]}`}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

function StatusPill({ good, pending, children }: { good?: boolean; pending?: boolean; children: React.ReactNode }) {
  const style = good ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600" : pending ? "border-amber-500/30 bg-amber-500/10 text-amber-600" : "border-red-500/30 bg-red-500/10 text-red-600";
  return <Badge className={`border ${style}`}>{children}</Badge>;
}

export default function AdminConsole() {
  const { isConnected } = useAccount();
  const sign = useEip712Sign();
  const { toast } = useToast();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [skills, setSkills] = useState<DbSkill[] | null>(null);
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [mintingId, setMintingId] = useState<string | null>(null);
  const [runtimeLoading, setRuntimeLoading] = useState(false);
  const [storageLoading, setStorageLoading] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!isConnected) return;
    setLoading(true);
    try {
      const signature = await sign("admin:overview");
      setOverview(await adminApi.overview(signature));
    } catch (error) {
      toast({ title: "Could not load operations", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [isConnected, sign, toast]);

  const loadSkills = useCallback(async () => {
    setSkillsLoading(true);
    try {
      const signature = await sign("admin:list-skills");
      const result = await adminApi.listSkills(signature);
      setSkills(result.skills);
    } catch (error) {
      toast({ title: "Could not load skills", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setSkillsLoading(false);
    }
  }, [sign, toast]);

  const mintSkill = useCallback(async (skill: DbSkill) => {
    if (!window.confirm(`Mint ${String(skill.meta?.name ?? skill.repoUrl)} on-chain? This starts a server-side governance action.`)) return;
    setMintingId(skill.skillId);
    try {
      const signature = await sign("admin:mint-skill");
      await adminApi.mintSkill(skill.skillId, signature);
      toast({ title: "Mint submitted", description: "The skill record has been updated. Refresh the list for its latest status." });
      await loadSkills();
    } catch (error) {
      toast({ title: "Mint failed", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setMintingId(null);
    }
  }, [loadSkills, sign, toast]);

  const refreshRuntime = useCallback(async () => {
    setRuntimeLoading(true);
    try {
      const signature = await sign("admin:refresh-ai");
      const result = await adminApi.refreshAiRuntime(signature);
      setOverview(current => current ? { ...current, ai: result.ai, refreshedAt: new Date().toISOString() } : current);
      toast({ title: "AI runtime verified", description: result.ai.modelId ?? "A model is ready." });
    } catch (error) {
      toast({ title: "AI verification failed", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setRuntimeLoading(false);
    }
  }, [sign, toast]);

  const validateStorage = useCallback(async () => {
    setStorageLoading(true);
    try {
      const signature = await sign("admin:validate-storage");
      const result = await adminApi.validateStorage(signature);
      setOverview(current => current ? { ...current, storage: result.storage, refreshedAt: result.checkedAt } : current);
      toast({ title: "Storage signer checked", description: result.storage.detail });
    } catch (error) {
      toast({ title: "Storage check failed", description: error instanceof Error ? error.message : "Try again.", variant: "destructive" });
    } finally {
      setStorageLoading(false);
    }
  }, [sign, toast]);

  if (!isConnected) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Navbar />
        <main className="max-w-2xl mx-auto px-4 pt-32 text-center">
          <ShieldCheck className="w-12 h-12 mx-auto mb-4 text-primary" />
          <h1 className="text-2xl font-semibold">Admin Console</h1>
          <p className="mt-2 text-muted-foreground">Connect a platform admin, Oracle owner, SkillNFT owner, or Oracle operator wallet to view your permitted operations.</p>
          <div className="mt-8 flex justify-center"><ConnectButton /></div>
        </main>
      </div>
    );
  }

  const canGovern = overview?.role === "oracle_owner" || overview?.role === "platform_admin";
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-24 pb-16">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-6">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-primary" />
              <h1 className="text-2xl font-semibold">Admin Console</h1>
              {overview && <StatusPill good={overview.role !== "read_only"} pending={overview.role === "read_only"}>{roleLabel[overview.role]}</StatusPill>}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Operational control for marketplace quality, on-chain claims, runtime health, and secure storage.</p>
          </div>
          <Button variant="outline" onClick={loadOverview} disabled={loading} className="shrink-0">
            {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
            {overview ? "Refresh status" : "Load operations"}
          </Button>
        </div>

        {!overview ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/15 py-16 px-6 text-center">
            <Shield className="w-10 h-10 text-muted-foreground/50 mx-auto mb-3" />
            <h2 className="font-medium">Load your permitted operations</h2>
            <p className="mt-1 max-w-md mx-auto text-sm text-muted-foreground">This checks the connected wallet server-side before exposing operational details. No secret is sent to your browser.</p>
          </div>
        ) : (
          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="w-full justify-start overflow-x-auto h-auto min-h-10 p-1 bg-muted/60">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="claims" className="gap-2">Claims {overview.counts.pendingClaims > 0 && <span className="rounded-full bg-amber-500/15 px-1.5 text-xs text-amber-600">{overview.counts.pendingClaims}</span>}</TabsTrigger>
              <TabsTrigger value="tags">Tags</TabsTrigger>
              <TabsTrigger value="skills">Skills</TabsTrigger>
              <TabsTrigger value="runtime">AI Runtime</TabsTrigger>
              <TabsTrigger value="storage">Storage &amp; Signers</TabsTrigger>
              <TabsTrigger value="governance">Governance</TabsTrigger>
              <TabsTrigger value="ranked-mint">Imports</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-6 space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Metric label="Pending claims" value={overview.counts.pendingClaims} tone="amber" />
                <Metric label="Skills indexed" value={overview.counts.skills} />
                <Metric label="Bundles indexed" value={overview.counts.bundles} />
                <Metric label="AI runtime" value={overview.ai.status === "ready" ? "Ready" : "Check"} tone={overview.ai.status === "ready" ? "emerald" : "amber"} />
              </div>
              <div className="grid lg:grid-cols-3 gap-4">
                <section className="lg:col-span-2 rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2"><Activity className="w-4 h-4 text-primary" /><h2 className="font-medium">Attention queue</h2></div>
                  <div className="mt-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2"><span>Claims waiting for review</span><StatusPill pending={overview.counts.pendingClaims > 0} good={overview.counts.pendingClaims === 0}>{overview.counts.pendingClaims}</StatusPill></div>
                    <div className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2"><span>0G network state</span><StatusPill good={overview.network.healthy}>{overview.network.healthy ? "Connected" : "Unavailable"}</StatusPill></div>
                    <div className="flex items-center justify-between rounded-lg bg-muted/30 px-3 py-2"><span>Server governance signer</span><StatusPill good={overview.governance.serverAdminSignerConfigured} pending={!overview.governance.serverAdminSignerConfigured}>{overview.governance.serverAdminSignerConfigured ? "Configured" : "Not configured"}</StatusPill></div>
                  </div>
                </section>
                <section className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2"><UsersRound className="w-4 h-4 text-primary" /><h2 className="font-medium">Oracle access</h2></div>
                  <dl className="mt-4 space-y-3 text-xs">
                    <div><dt className="text-muted-foreground">Network</dt><dd className="mt-0.5 font-medium">{overview.network.name}</dd></div>
                    <div><dt className="text-muted-foreground">Oracle</dt><dd className="mt-0.5 font-mono">{short(overview.contracts.oracleAddress)}</dd></div>
                    <div><dt className="text-muted-foreground">Owner</dt><dd className="mt-0.5 font-mono">{short(overview.contracts.oracleOwner)}</dd></div>
                    <div><dt className="text-muted-foreground">SkillNFT pointer</dt><dd className="mt-0.5 font-mono">{short(overview.contracts.skillNftAddress)}</dd></div>
                     <div><dt className="text-muted-foreground">SkillNFT owner</dt><dd className="mt-0.5 font-mono">{short(overview.contracts.skillNftOwner)}</dd></div>
                  </dl>
                </section>
              </div>
            </TabsContent>

            <TabsContent value="claims"><AdminClaims embedded /></TabsContent>
            <TabsContent value="tags"><AdminTagManager embedded /></TabsContent>

            <TabsContent value="skills" className="mt-6">
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div><h2 className="font-medium">Skill operations</h2><p className="text-sm text-muted-foreground">Review indexed Skills and run the governance mint flow when permitted.</p></div>
                  <Button onClick={loadSkills} disabled={skillsLoading} variant="outline">{skillsLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}{skills ? "Refresh skills" : "Load skills"}</Button>
                </div>
                {skills && <div className="mt-5 divide-y divide-border">
                  {skills.map(skill => <div key={skill.skillId} className="py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="min-w-0 flex-1"><p className="font-medium truncate">{String(skill.meta?.name ?? skill.repoUrl)}</p><p className="mt-0.5 text-xs text-muted-foreground font-mono truncate">{skill.tokenId ? `#${skill.tokenId} · ` : ""}{skill.repoUrl}</p></div>
                    <div className="flex items-center gap-2"><Badge variant="outline">{skill.mintStatus}</Badge><Badge variant="outline">{skill.reviewStatus}</Badge>{skill.mintStatus === "pending" && <Button size="sm" variant="outline" disabled={!canGovern || mintingId === skill.skillId} onClick={() => mintSkill(skill)}>{mintingId === skill.skillId && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}Mint</Button>}</div>
                  </div>)}
                  {skills.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No skills are indexed.</p>}
                </div>}
              </section>
            </TabsContent>

            <TabsContent value="runtime" className="mt-6">
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-2"><BrainCircuit className="w-5 h-5 text-primary" /><div><h2 className="font-medium">AI Runtime</h2><p className="text-sm text-muted-foreground">Model selection is persisted only after a successful bounded verification request.</p></div></div><Button variant="outline" disabled={!canGovern || runtimeLoading} onClick={refreshRuntime}>{runtimeLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <RefreshCw className="w-4 h-4 mr-2" />}Re-verify model</Button></div>
                <dl className="mt-5 grid sm:grid-cols-3 gap-3 text-sm"><div className="rounded-lg bg-muted/30 p-3"><dt className="text-xs text-muted-foreground">Status</dt><dd className="mt-1"><StatusPill good={overview.ai.status === "ready"} pending={overview.ai.status !== "ready"}>{overview.ai.status === "ready" ? "Ready" : "Needs verification"}</StatusPill></dd></div><div className="rounded-lg bg-muted/30 p-3"><dt className="text-xs text-muted-foreground">Model</dt><dd className="mt-1 font-mono text-xs break-all">{overview.ai.modelId ?? "No verified model"}</dd></div><div className="rounded-lg bg-muted/30 p-3"><dt className="text-xs text-muted-foreground">Last validated</dt><dd className="mt-1">{overview.ai.validatedAt ? new Date(overview.ai.validatedAt).toLocaleString() : "Not recorded"}</dd></div></dl>
                {!canGovern && <p className="mt-4 text-xs text-amber-600">Only the Oracle owner or platform admin can force a model re-verification.</p>}
              </section>
            </TabsContent>

            <TabsContent value="storage" className="mt-6">
              <section className="rounded-xl border border-border bg-card p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-2"><Database className="w-5 h-5 text-primary" /><div><h2 className="font-medium">Storage &amp; Signers</h2><p className="text-sm text-muted-foreground">Upload keys stay on the server and are validated against management privileges.</p></div></div><Button variant="outline" disabled={storageLoading} onClick={validateStorage}>{storageLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Wrench className="w-4 h-4 mr-2" />}Validate signer</Button></div>
                <div className="mt-5 grid sm:grid-cols-3 gap-3 text-sm"><div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Uploader</p><p className="mt-1 font-mono text-xs">{short(overview.storage.address)}</p></div><div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Privilege check</p><p className="mt-1"><StatusPill good={overview.storage.uploadOnly === true} pending={overview.storage.uploadOnly === null}>{overview.storage.uploadOnly === true ? "Upload only" : overview.storage.uploadOnly === false ? "Unsafe" : "Unknown"}</StatusPill></p></div><div className="rounded-lg bg-muted/30 p-3"><p className="text-xs text-muted-foreground">Source</p><p className="mt-1 font-mono text-xs">{overview.storage.source ?? "Unconfigured"}</p></div></div>
                <div className={`mt-4 rounded-lg border p-3 text-sm ${overview.storage.usesLegacyFallback || overview.storage.uploadOnly === false ? "border-amber-500/30 bg-amber-500/5" : "border-border bg-muted/20"}`}><div className="flex gap-2"><TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" /><p>{overview.storage.detail} Named uploader profile switching is intentionally unavailable until profiles are configured server-side.</p></div></div>
              </section>
            </TabsContent>

            <TabsContent value="governance">
              <AdminGovernance />
            </TabsContent>
            <TabsContent value="ranked-mint">
              <AdminRankedMint />
            </TabsContent>
          </Tabs>
        )}
      </main>
    </div>
  );
}