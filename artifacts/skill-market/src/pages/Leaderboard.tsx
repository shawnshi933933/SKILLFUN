import { useState } from "react";
import { useLeaderboard } from "@/hooks/use-skills";
import { useAccount } from "wagmi";
import Navbar from "@/components/Navbar";
import {
  Loader2,
  AlertCircle,
  Activity,
  ExternalLink,
  Award,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

export default function Leaderboard() {
  const pageSize = 100;
  const [offset, setOffset] = useState(0);
  const { address } = useAccount();
  const { data, isLoading, error } = useLeaderboard({ limit: pageSize, offset });

  const shortenAddress = (addr: string) => {
    if (!addr || addr.length < 10) return addr;
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  const getRankBadge = (rank: number) => {
    if (rank === 1) return "bg-yellow-500/15 text-yellow-600 border-yellow-500/30";
    if (rank === 2) return "bg-slate-400/15 text-slate-500 border-slate-400/30";
    if (rank === 3) return "bg-amber-600/15 text-amber-700 border-amber-600/30";
    return "bg-secondary text-muted-foreground border-border";
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="max-w-4xl mx-auto px-4 pt-24 pb-16">
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight mb-2">Mint Leaderboard</h1>
          <p className="text-muted-foreground">
            Ranking of wallets by successful, Market-visible Skill NFT mints.
          </p>
        </div>

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-32 gap-4 text-muted-foreground bg-card border border-border rounded-xl shadow-sm" data-testid="leaderboard-loading">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <span className="text-sm font-medium">Loading leaderboard from 0G Mainnet...</span>
          </div>
        )}

        {error && !isLoading && (
          <div className="flex flex-col items-center justify-center py-20 gap-4 text-destructive bg-destructive/5 border border-destructive/20 rounded-xl" data-testid="leaderboard-error">
            <AlertCircle className="w-10 h-10" />
            <span className="text-sm font-medium">Failed to load leaderboard data. Please try again later.</span>
          </div>
        )}

        {!isLoading && !error && data && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
              <div className="bg-card border border-border rounded-xl p-5 shadow-sm flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-muted-foreground mb-1">Total Mints</div>
                  <div className="text-3xl font-bold" data-testid="text-total-mints">{data.totalMints.toLocaleString()}</div>
                </div>
                <Award className="w-10 h-10 text-primary/20" />
              </div>
              <div className="bg-card border border-border rounded-xl p-5 shadow-sm flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-muted-foreground mb-1">Unique Minters</div>
                  <div className="text-3xl font-bold" data-testid="text-total-minters">{data.totalMinters.toLocaleString()}</div>
                </div>
                <Activity className="w-10 h-10 text-primary/20" />
              </div>
            </div>

            {data.entries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 text-center gap-4 bg-card border border-border rounded-xl shadow-sm" data-testid="leaderboard-empty">
                <Activity className="w-10 h-10 text-muted-foreground" />
                <div>
                  <div className="font-semibold text-foreground mb-1">No minters yet</div>
                  <div className="text-sm text-muted-foreground">Be the first to mint a Skill NFT on 0G Chain.</div>
                </div>
              </div>
            ) : (
              <div className="bg-card border border-border rounded-xl overflow-hidden shadow-sm" data-testid="leaderboard-table">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-secondary/50 text-muted-foreground border-b border-border">
                      <tr>
                        <th className="px-6 py-4 font-semibold text-xs tracking-wider uppercase w-24 text-center">Rank</th>
                        <th className="px-6 py-4 font-semibold text-xs tracking-wider uppercase">Wallet</th>
                        <th className="px-6 py-4 font-semibold text-xs tracking-wider uppercase text-right">Mints</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {data.entries.map((entry) => {
                        const isMe = address && entry.wallet.toLowerCase() === address.toLowerCase();

                        return (
                          <tr 
                            key={entry.wallet} 
                            className={`transition-colors hover:bg-muted/30 ${isMe ? "bg-primary/5" : ""}`}
                            data-testid={`row-user-${entry.wallet}`}
                          >
                            <td className="px-6 py-4">
                              <div className="flex justify-center">
                                <div className={`flex items-center justify-center w-7 h-7 rounded-full font-bold text-xs border ${getRankBadge(entry.rank)}`}>
                                  {entry.rank}
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <a 
                                  href={`https://chainscan.0g.ai/address/${entry.wallet}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`font-mono text-sm hover:underline flex items-center gap-1.5 ${isMe ? "text-primary font-medium" : "text-foreground"}`}
                                  data-testid={`link-wallet-${entry.wallet}`}
                                >
                                  {shortenAddress(entry.wallet)}
                                  <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                </a>
                                {isMe && (
                                   <span
                                     className="text-[10px] uppercase tracking-wider font-semibold bg-primary/10 text-primary px-2 py-0.5 rounded border border-primary/20"
                                     data-testid={`badge-current-wallet-${entry.wallet}`}
                                   >
                                    You
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-6 py-4 text-right">
                              <span className="font-semibold text-base" data-testid={`text-mints-${entry.wallet}`}>
                                {entry.mintCount.toLocaleString()}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {data.totalMinters > data.limit && (
              <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm">
                <span className="text-muted-foreground">
                  Showing {data.offset + 1}–{Math.min(data.offset + data.entries.length, data.totalMinters)}
                  {" "}of {data.totalMinters.toLocaleString()} minters
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOffset(Math.max(0, data.offset - data.limit))}
                    disabled={data.offset === 0}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setOffset(data.offset + data.limit)}
                    disabled={!data.hasMore}
                    className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            {data.cachedAt > 0 && (
              <div className="mt-4 text-right text-xs text-muted-foreground" data-testid="text-leaderboard-updated">
                Last updated: {new Date(data.cachedAt).toLocaleTimeString()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
