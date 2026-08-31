import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { wagmiConfig } from "@/lib/wagmi";
import { ThemeProvider, useTheme } from "next-themes";
import { useMemo } from "react";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/Landing";
import Market from "@/pages/Market";
import Dashboard from "@/pages/Dashboard";
import Leaderboard from "@/pages/Leaderboard";
import SkillDetail from "@/pages/SkillDetail";
import BundleDetail from "@/pages/BundleDetail";
import CreateSkill from "@/pages/CreateSkill";
import CreateBundle from "@/pages/CreateBundle";
import Stake from "@/pages/Stake";
import Claim from "@/pages/Claim";
import Flywheel from "@/pages/Flywheel";
import Profile from "@/pages/Profile";
import CuratorSkills from "@/pages/CuratorSkills";
import CreatorSkills from "@/pages/CreatorSkills";
import AdminClaims from "@/pages/AdminClaims";
import AdminTagManager from "@/pages/AdminTagManager";
import AdminConsole from "@/pages/AdminConsole";
import Docs from "@/pages/Docs";

import "@rainbow-me/rainbowkit/styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      // React Query defaults to this behavior, but spell it out because the
      // app has several live queries and inactive tabs must not keep polling.
      refetchIntervalInBackground: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route path="/" component={Landing} />
      <Route path="/app/market" component={Market} />
      <Route path="/app/skill/:id" component={SkillDetail} />
      <Route path="/app/bundle/:id" component={BundleDetail} />
      <Route path="/app/create" component={CreateSkill} />
      <Route path="/app/create-bundle" component={CreateBundle} />
      <Route path="/app/stake" component={Stake} />
      <Route path="/app/claim" component={Claim} />
      <Route path="/app/flywheel" component={Flywheel} />
      <Route path="/app/profile" component={Profile} />
      <Route path="/app/dashboard" component={Dashboard} />
      <Route path="/app/leaderboard" component={Leaderboard} />
      <Route path="/app/curator/skills" component={CuratorSkills} />
      <Route path="/app/creator/skills" component={CreatorSkills} />
      <Route path="/app/admin" component={AdminConsole} />
      <Route path="/app/admin/claims"><AdminClaims /></Route>
      <Route path="/app/admin/tags"><AdminTagManager /></Route>
      <Route path="/app/docs" component={Docs} />
      <Route component={NotFound} />
    </Switch>
  );
}

export default function App() {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      storageKey="skillfun-theme"
      disableTransitionOnChange
    >
      <AppProviders />
    </ThemeProvider>
  );
}

function AppProviders() {
  const { resolvedTheme } = useTheme();
  const rainbowTheme = useMemo(() => {
    const isDark = resolvedTheme === "dark";
    const createTheme = isDark ? darkTheme : lightTheme;
    return createTheme({
      accentColor: isDark ? "#A78BFA" : "hsl(265 85% 65%)",
      accentColorForeground: isDark ? "#0F0B1A" : "white",
      borderRadius: "medium",
    });
  }, [resolvedTheme]);

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rainbowTheme}>
          <TooltipProvider>
            <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
              <Router />
            </WouterRouter>
            <Toaster />
          </TooltipProvider>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
