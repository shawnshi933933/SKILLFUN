import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { skillsApi, bundlesApi, chainApi, authApi, proofsApi, leaderboardApi, statsApi } from "@/lib/api";
import { syncSkillStarsInListCache } from "@/lib/skill-stars-cache";

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------
export function useSkills(params?: Parameters<typeof skillsApi.list>[0]) {
  return useQuery({
    queryKey: ["skills", params],
    queryFn: () => skillsApi.list(params),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

export function useSkill(id: string | undefined) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["skill", id],
    queryFn: () => skillsApi.get(id!),
    enabled: !!id,
    staleTime: 30_000,
  });

  const skill = query.data?.skill;
  useEffect(() => {
    if (!skill) return;
    queryClient.setQueriesData(
      { queryKey: ["skills"] },
      (current) => syncSkillStarsInListCache(current, skill),
    );
  }, [
    queryClient,
    skill?.skillId,
    skill?.githubStars,
    skill?.githubStarsUpdatedAt,
    skill?.githubStarsCached,
  ]);

  return query;
}

// ---------------------------------------------------------------------------
// Bundles
// ---------------------------------------------------------------------------
export function useBundles(params?: Parameters<typeof bundlesApi.list>[0]) {
  return useQuery({
    queryKey: ["bundles", params],
    queryFn: () => bundlesApi.list(params),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
}

export function useMarketTags() {
  return useQuery({
    queryKey: ["market-tags"],
    queryFn: statsApi.marketTags,
    staleTime: 60_000,
  });
}

export function usePlatformStats() {
  return useQuery({
    queryKey: ["platform-stats"],
    queryFn: statsApi.get,
    staleTime: 60_000,
  });
}

export function useBundle(id: string | undefined) {
  return useQuery({
    queryKey: ["bundle", id],
    queryFn: () => bundlesApi.get(id!),
    enabled: !!id,
    staleTime: 30_000,
  });
}

export function useBundleAnalytics(id: string | undefined) {
  return useQuery({
    queryKey: ["bundle-analytics", id],
    queryFn: () => bundlesApi.analytics(id!),
    enabled: !!id,
    staleTime: 20_000,
    refetchInterval: 30_000,
  });
}

// ---------------------------------------------------------------------------
// Skill stats (public — invocation count + W0G earned)
// ---------------------------------------------------------------------------
export function useSkillBundles(id: string | undefined) {
  return useQuery({
    queryKey: ["skill-bundles", id],
    queryFn: () => skillsApi.getBundles(id!),
    enabled: !!id,
    staleTime: 30_000,
  });
}

export function useSkillStats(id: string | undefined) {
  return useQuery({
    queryKey: ["skill-stats", id],
    queryFn: () => proofsApi.stats(id!),
    enabled: !!id,
    staleTime: 20_000,
    refetchInterval: 30_000,
  });
}

// ---------------------------------------------------------------------------
// Public Mint leaderboard
// ---------------------------------------------------------------------------
export function useLeaderboard(params: { limit?: number; offset?: number } = {}) {
  const limit = params.limit ?? 100;
  const offset = params.offset ?? 0;
  return useQuery({
    queryKey: ["leaderboard", limit, offset],
    queryFn: () => leaderboardApi.get({ limit, offset }),
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

// ---------------------------------------------------------------------------
// Chain reads (BFF)
// ---------------------------------------------------------------------------
export function useChainSkill(tokenId: number | null | undefined) {
  return useQuery({
    queryKey: ["chain-skill", tokenId],
    queryFn: () => chainApi.skill(tokenId!),
    enabled: tokenId != null,
    staleTime: 15_000,
  });
}

export function useChainBalance(address: string | undefined) {
  return useQuery({
    queryKey: ["chain-balance", address?.toLowerCase()],
    queryFn: () => chainApi.balance(address!),
    enabled: !!address,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useChainOracle(tokenId: number | null | undefined) {
  return useQuery({
    queryKey: ["chain-oracle", tokenId],
    queryFn: () => chainApi.oracle(tokenId!),
    enabled: tokenId != null,
    staleTime: 30_000,
  });
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
export function useAuthMe() {
  return useQuery({
    queryKey: ["auth-me"],
    queryFn: () => authApi.me(),
    staleTime: 60_000,
  });
}
