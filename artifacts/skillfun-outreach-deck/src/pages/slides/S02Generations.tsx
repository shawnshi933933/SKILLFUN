export default function S02Generations() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0d0f14] text-white font-body px-[6vw] py-[5vh]">
      <div className="absolute left-0 top-0 bottom-0 w-[0.35vw] bg-primary" />
      <div className="absolute left-0 right-0 top-0 h-[0.18vh] bg-[linear-gradient(90deg,#6d35f2,#22d3ee,transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_55%_at_50%_58%,rgba(109,53,242,0.13),transparent_68%)]" />

      <div className="relative z-10">
        <div className="font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase text-[#22d3ee]">
          Three generations of AI Skills
        </div>
        <div className="font-display font-bold text-[4vw] leading-[1.02] tracking-[-0.04em] mt-[1vh]">
          The market took <span className="text-[#8f63ff]">three generations</span> to get here.
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[27vh] bottom-[4vh] z-10 flex gap-[1.5vw]">
        <div className="relative flex-1 rounded-[1.2vw] border border-[#4b5280]/50 bg-[#4b5280]/10 p-[1.7vw] flex flex-col">
          <div className="flex items-center gap-[0.8vw]">
            <span className="rounded-[0.5vw] border border-[#4b5280]/60 bg-black/25 px-[0.7vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#7b8fcc]">
              v1.0
            </span>
            <span className="rounded-[0.5vw] border border-[#4b5280]/50 bg-[#4b5280]/15 px-[0.7vw] py-[0.45vh] text-[1.5vw] text-[#9da3c8]">
              Static Directory
            </span>
          </div>
          <div className="font-display font-bold text-[2.8vw] mt-[2vh]">SkillHub</div>
          <div className="text-[1.7vw] text-[#a4a8bd] mt-[0.5vh]">Discover</div>
          <div className="mt-[3vh] space-y-[1.8vh]">
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#69719f]">●</span><span>Hand-curated list</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#69719f]">●</span><span>No payment layer</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#69719f]">●</span><span>No usage tracking</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#69719f]">●</span><span>No business model</span></div>
          </div>
          <div className="mt-auto pt-[2.2vh] border-t border-[#4b5280]/50 text-[1.5vw] font-semibold text-[#74798f]">
            Discovery only
          </div>
          <div className="absolute -right-[1.3vw] top-1/2 z-20 text-[2.2vw] text-[#5a5d70]">→</div>
        </div>

        <div className="relative flex-1 rounded-[1.2vw] border border-[#0ea5e9]/45 bg-[#0ea5e9]/8 p-[1.7vw] flex flex-col">
          <div className="flex items-center gap-[0.8vw]">
            <span className="rounded-[0.5vw] border border-[#0ea5e9]/50 bg-black/25 px-[0.7vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#38bdf8]">
              v2.0
            </span>
            <span className="rounded-[0.5vw] border border-[#0ea5e9]/45 bg-[#0ea5e9]/10 px-[0.7vw] py-[0.45vh] text-[1.5vw] text-[#55c8f7]">
              Web2 Platform
            </span>
          </div>
          <div className="font-display font-bold text-[2.8vw] mt-[2vh]">MCP Market</div>
          <div className="text-[1.7vw] text-[#72d4f9] mt-[0.5vh]">Connect</div>
          <div className="mt-[3vh] space-y-[1.8vh]">
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#22b8ee]">●</span><span>Centralized registry</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#22b8ee]">●</span><span>Subscription billing</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#22b8ee]">●</span><span>Platform controls revenue</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#b5b8c9]"><span className="text-[#22b8ee]">●</span><span>Creators need a middleman</span></div>
          </div>
          <div className="mt-auto pt-[2.2vh] border-t border-[#0ea5e9]/40 text-[1.5vw] font-semibold text-[#55c8f7]">
            Monetized — platform-owned
          </div>
          <div className="absolute -right-[1.3vw] top-1/2 z-20 text-[2.2vw] text-[#5a5d70]">→</div>
        </div>

        <div className="relative flex-1 rounded-[1.2vw] border border-[#8b5cf6]/65 bg-[#8b5cf6]/12 p-[1.7vw] flex flex-col shadow-[0_0_4vw_rgba(109,53,242,0.18)]">
          <div className="flex items-center gap-[0.8vw]">
            <span className="rounded-[0.5vw] border border-[#8b5cf6]/60 bg-black/25 px-[0.7vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#a78bfa]">
              v3.0
            </span>
            <span className="rounded-[0.5vw] border border-[#8b5cf6]/55 bg-[#8b5cf6]/15 px-[0.7vw] py-[0.45vh] text-[1.5vw] text-[#c4b5fd]">
              Agent Native
            </span>
          </div>
          <div className="font-display font-bold text-[2.8vw] mt-[2vh] text-[#b18aff]">SkillFun</div>
          <div className="text-[1.7vw] text-[#d2c2ff] mt-[0.5vh]">Own, Bundle & Earn</div>
          <div className="mt-[3vh] space-y-[1.8vh]">
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#ddd7ed]"><span className="text-[#9b6cff]">●</span><span>Skills as ERC-7857 NFTs</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#ddd7ed]"><span className="text-[#9b6cff]">●</span><span>Bundles expose one MCP endpoint</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#ddd7ed]"><span className="text-[#9b6cff]">●</span><span>Pay-per-call via x402</span></div>
            <div className="flex gap-[0.8vw] text-[1.7vw] text-[#ddd7ed]"><span className="text-[#9b6cff]">●</span><span>Revenue flows to participants</span></div>
          </div>
          <div className="mt-auto pt-[2.2vh] border-t border-[#8b5cf6]/50 text-[1.5vw] font-semibold text-[#b99cff]">
            Programmable assets
          </div>
        </div>
      </div>
    </div>
  );
}