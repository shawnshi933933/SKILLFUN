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
        <div className="font-display font-bold text-[4.2vw] leading-[1.02] tracking-[-0.04em] mt-[1vh]">
          From static files to an <span className="text-[#8f63ff]">Agent economy.</span>
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[25vh] bottom-[5vh] z-10 flex items-stretch gap-[2.5vw]">

        {/* V1.0 */}
        <div className="w-[20vw] relative rounded-[1.2vw] border border-[#4b5280]/50 bg-[#151722] p-[1.8vw] flex flex-col opacity-80 transition-opacity hover:opacity-100">
          <div className="flex items-center gap-[0.8vw]">
            <span className="rounded-[0.5vw] border border-[#4b5280]/60 bg-black/40 px-[0.7vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#7b8fcc]">
              v1.0
            </span>
            <span className="text-[1.5vw] text-[#7b8fcc] font-medium tracking-wide">
              Directory
            </span>
          </div>
          <div className="font-display font-bold text-[2.5vw] mt-[1.5vh] text-[#c2c5d6] leading-none">SkillHub</div>
          <div className="text-[1.5vw] text-[#7b8fcc] mt-[0.5vh] uppercase tracking-wider font-semibold">Discover</div>

          <div className="my-[2vh] flex-1 flex items-center justify-center opacity-60">
            <svg viewBox="0 0 200 140" className="w-full h-full overflow-visible max-h-[16vh]">
              <g transform="translate(10, 10)">
                <rect x="0" y="0" width="180" height="120" rx="8" fill="#151722" stroke="#4b5280" strokeWidth="2" />
                <path d="M 0 8 Q 0 0 8 0 L 172 0 Q 180 0 180 8 L 180 24 L 0 24 Z" fill="#2d3354" />
                <circle cx="15" cy="12" r="3" fill="#4b5280" />
                <circle cx="25" cy="12" r="3" fill="#4b5280" />
                <circle cx="35" cy="12" r="3" fill="#4b5280" />
                <rect x="20" y="35" width="140" height="16" rx="4" fill="#202438" stroke="#4b5280" strokeWidth="1" />
                <g transform="translate(20, 60)">
                  <rect x="0" y="0" width="65" height="20" rx="4" fill="#202438" />
                  <rect x="8" y="8" width="30" height="4" rx="2" fill="#4b5280" />
                  <rect x="75" y="0" width="65" height="20" rx="4" fill="#202438" />
                  <rect x="83" y="8" width="40" height="4" rx="2" fill="#4b5280" />
                </g>
                <g transform="translate(20, 85)">
                  <rect x="0" y="0" width="65" height="20" rx="4" fill="#202438" />
                  <rect x="8" y="8" width="45" height="4" rx="2" fill="#4b5280" />
                  <rect x="75" y="0" width="65" height="20" rx="4" fill="#202438" />
                  <rect x="83" y="8" width="25" height="4" rx="2" fill="#4b5280" />
                </g>
              </g>
            </svg>
          </div>

          <div className="mt-auto pt-[2vh] border-t border-[#4b5280]/45">
            <div className="text-[1.7vw] font-display font-bold text-[#aeb3ce]">Files to find</div>
            <div className="text-[1.5vw] text-[#747a9b] mt-[0.5vh]">Useful, but static.</div>
          </div>

          <div className="absolute right-[-2vw] top-1/2 -translate-y-1/2 z-20 text-[#4b5280] w-[1.5vw]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </div>
        </div>

        {/* V2.0 */}
        <div className="w-[20vw] relative rounded-[1.2vw] border border-[#0ea5e9]/40 bg-[#081e2f] p-[1.8vw] flex flex-col opacity-90 transition-opacity hover:opacity-100">
          <div className="flex items-center gap-[0.8vw]">
            <span className="rounded-[0.5vw] border border-[#0ea5e9]/50 bg-black/40 px-[0.7vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#38bdf8]">
              v2.0
            </span>
            <span className="text-[1.5vw] text-[#38bdf8] font-medium tracking-wide">
              Platform
            </span>
          </div>
          <div className="font-display font-bold text-[2.5vw] mt-[1.5vh] text-[#e0f2fe] leading-none">MCP Market</div>
          <div className="text-[1.5vw] text-[#38bdf8] mt-[0.5vh] uppercase tracking-wider font-semibold">Connect</div>

          <div className="my-[2vh] flex-1 flex items-center justify-center opacity-80">
            <svg viewBox="0 0 200 140" className="w-full h-full overflow-visible max-h-[16vh]">
              <defs>
                <filter id="v2-glow">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g transform="translate(100, 70)">
                <path d="M 0 0 L -45 -35" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="4 4" opacity="0.6" />
                <path d="M 0 0 L 45 -35" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="4 4" opacity="0.6" />
                <path d="M 0 0 L -45 35" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="4 4" opacity="0.6" />
                <path d="M 0 0 L 45 35" stroke="#0ea5e9" strokeWidth="2" strokeDasharray="4 4" opacity="0.6" />

                <circle cx="-22.5" cy="-17.5" r="3" fill="#38bdf8" />
                <circle cx="22.5" cy="-17.5" r="3" fill="#38bdf8" />
                <circle cx="-22.5" cy="17.5" r="3" fill="#38bdf8" />
                <circle cx="22.5" cy="17.5" r="3" fill="#38bdf8" />

                <circle cx="-45" cy="-35" r="14" fill="#082f49" stroke="#0ea5e9" strokeWidth="2" />
                <circle cx="45" cy="-35" r="14" fill="#082f49" stroke="#0ea5e9" strokeWidth="2" />
                <circle cx="-45" cy="35" r="14" fill="#082f49" stroke="#0ea5e9" strokeWidth="2" />
                <circle cx="45" cy="35" r="14" fill="#082f49" stroke="#0ea5e9" strokeWidth="2" />

                <g transform="translate(-45, -35)">
                  <rect x="-4" y="0" width="8" height="6" rx="1" fill="#7dd3fc" />
                  <path d="M-2 0 V-2 A2 2 0 0 1 2 -2 V0" stroke="#7dd3fc" strokeWidth="1" fill="none" />
                </g>
                <g transform="translate(45, -35)">
                  <rect x="-4" y="0" width="8" height="6" rx="1" fill="#7dd3fc" />
                  <path d="M-2 0 V-2 A2 2 0 0 1 2 -2 V0" stroke="#7dd3fc" strokeWidth="1" fill="none" />
                </g>
                <g transform="translate(-45, 35)">
                  <rect x="-4" y="0" width="8" height="6" rx="1" fill="#7dd3fc" />
                  <path d="M-2 0 V-2 A2 2 0 0 1 2 -2 V0" stroke="#7dd3fc" strokeWidth="1" fill="none" />
                </g>
                <g transform="translate(45, 35)">
                  <rect x="-4" y="0" width="8" height="6" rx="1" fill="#7dd3fc" />
                  <path d="M-2 0 V-2 A2 2 0 0 1 2 -2 V0" stroke="#7dd3fc" strokeWidth="1" fill="none" />
                </g>

                <circle cx="0" cy="0" r="24" fill="#082f49" stroke="#38bdf8" strokeWidth="3" filter="url(#v2-glow)" />
                <circle cx="0" cy="0" r="12" fill="#0c4a6e" />
                <text x="0" y="5" fill="#bae6fd" fontSize="16" fontWeight="bold" textAnchor="middle">$</text>
              </g>
            </svg>
          </div>

          <div className="mt-auto pt-[2vh] border-t border-[#0ea5e9]/35">
            <div className="text-[1.7vw] font-display font-bold text-[#bae6fd]">Connections to rent</div>
            <div className="text-[1.5vw] text-[#69bde2] mt-[0.5vh]">Useful, but platform-owned.</div>
          </div>

          <div className="absolute right-[-2vw] top-1/2 -translate-y-1/2 z-20 text-[#0ea5e9] w-[1.5vw]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </div>
        </div>

        {/* V3.0 */}
        <div className="flex-1 relative rounded-[1.5vw] border-2 border-[#a855f7]/60 bg-[#160b33] p-[2.5vw] flex flex-col shadow-[0_0_6vw_rgba(139,92,246,0.25)] z-20 scale-[1.03]">
          <div className="absolute inset-0 rounded-[1.5vw] bg-gradient-to-b from-[#8b5cf6]/10 to-transparent pointer-events-none" />

          <div className="relative z-10 flex flex-col h-full">
            <div className="flex items-center gap-[1vw]">
              <span className="rounded-[0.5vw] border border-[#a855f7] bg-[#a855f7]/20 px-[0.8vw] py-[0.45vh] font-display font-bold text-[1.5vw] text-[#d8b4fe] shadow-[0_0_1vw_rgba(168,85,247,0.4)]">
                v3.0
              </span>
              <span className="text-[1.5vw] text-[#d8b4fe] font-medium tracking-wide">
                Agent Native
              </span>
            </div>

            <div className="flex items-baseline gap-[1vw] mt-[1.5vh]">
              <div className="font-display font-bold text-[3.8vw] text-transparent bg-clip-text bg-gradient-to-r from-[#f3e8ff] via-[#d8b4fe] to-[#a855f7] leading-none drop-shadow-sm">
                SkillFun
              </div>
              <div className="text-[1.5vw] text-[#c4b5fd] font-bold tracking-[0.08em] whitespace-nowrap">
                Own · Bundle · Earn
              </div>
            </div>

            <div className="flex-1 flex items-center justify-center -mx-[2vw] my-[1.5vh]">
              <svg viewBox="0 0 440 200" className="w-full h-full overflow-visible max-h-[22vh]">
                <defs>
                  <linearGradient id="v3-glow" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#c084fc" />
                    <stop offset="100%" stopColor="#3b82f6" />
                  </linearGradient>
                  <linearGradient id="v3-bundle" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="rgba(168,85,247,0.15)" />
                    <stop offset="100%" stopColor="rgba(59,130,246,0.05)" />
                  </linearGradient>
                  <filter id="neon-glow" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="4" result="blur1" />
                    <feGaussianBlur stdDeviation="8" result="blur2" />
                    <feMerge>
                      <feMergeNode in="blur2" />
                      <feMergeNode in="blur1" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <filter id="neon-glow-strong" x="-50%" y="-50%" width="200%" height="200%">
                    <feGaussianBlur stdDeviation="6" result="blur1" />
                    <feGaussianBlur stdDeviation="15" result="blur2" />
                    <feMerge>
                      <feMergeNode in="blur2" />
                      <feMergeNode in="blur1" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                <circle cx="220" cy="100" r="90" fill="url(#v3-glow)" opacity="0.2" filter="url(#neon-glow-strong)" />

                <g transform="translate(60, 100)">
                  <circle cx="0" cy="0" r="28" fill="#0f172a" stroke="#3b82f6" strokeWidth="2" filter="url(#neon-glow)" />
                  <circle cx="0" cy="0" r="22" fill="#1e3a8a" opacity="0.5" />
                  <rect x="-6" y="-6" width="12" height="12" rx="3" fill="#93c5fd" />
                  <path d="M0 -15 L0 -9 M0 9 L0 15 M-15 0 L-9 0 M9 0 L15 0" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" />
                  <text x="0" y="45" fill="#93c5fd" fontSize="12" fontWeight="bold" textAnchor="middle" letterSpacing="1">AGENT</text>
                </g>

                <g>
                  <path d="M95 100 L 155 100" stroke="#3b82f6" strokeWidth="3" strokeDasharray="8 6" opacity="0.8" />
                  <g transform="translate(125, 100)">
                    <circle cx="0" cy="0" r="14" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" filter="url(#neon-glow)" />
                    <polygon points="-3,-5 4,-5 1,0 6,-1 -2,7 1,2 -5,3" fill="#7dd3fc" />
                  </g>
                  <text x="125" y="80" fill="#7dd3fc" fontSize="10" fontWeight="bold" textAnchor="middle">x402</text>
                </g>

                <g transform="translate(160, 30)">
                  <rect x="0" y="0" width="140" height="140" rx="20" fill="url(#v3-bundle)" stroke="#a855f7" strokeWidth="2" strokeDasharray="6 6" />
                  <rect x="50" y="-12" width="40" height="24" rx="12" fill="#1e1b4b" stroke="#a855f7" strokeWidth="2" />
                  <text x="70" y="3" fill="#d8b4fe" fontSize="10" fontWeight="bold" textAnchor="middle" letterSpacing="1">MCP</text>

                  <g transform="translate(30, 25)">
                    <rect x="0" y="0" width="36" height="36" rx="8" fill="#2e1065" stroke="#c084fc" strokeWidth="2" filter="url(#neon-glow)" />
                    <path d="M10 18 L26 18 M18 10 L18 26" stroke="#e9d5ff" strokeWidth="2" strokeLinecap="round" />
                  </g>

                  <g transform="translate(74, 25)">
                    <rect x="0" y="0" width="36" height="36" rx="8" fill="#2e1065" stroke="#c084fc" strokeWidth="2" filter="url(#neon-glow)" />
                    <circle cx="18" cy="18" r="6" fill="none" stroke="#e9d5ff" strokeWidth="2" />
                  </g>

                  <g transform="translate(52, 75)">
                    <rect x="0" y="0" width="36" height="36" rx="8" fill="#2e1065" stroke="#c084fc" strokeWidth="2" filter="url(#neon-glow)" />
                    <path d="M12 22 L18 14 L24 22" stroke="#e9d5ff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </g>

                  <path d="M 48 43 L 74 43" stroke="#a855f7" strokeWidth="2" opacity="0.6" strokeDasharray="3 3" />
                  <path d="M 48 61 L 70 75" stroke="#a855f7" strokeWidth="2" opacity="0.6" strokeDasharray="3 3" />
                  <path d="M 92 61 L 70 75" stroke="#a855f7" strokeWidth="2" opacity="0.6" strokeDasharray="3 3" />
                </g>

                <g>
                  <path d="M 305 85 L 350 65" stroke="#10b981" strokeWidth="2" strokeDasharray="6 4" opacity="0.8" />
                  <path d="M 305 115 L 350 135" stroke="#10b981" strokeWidth="2" strokeDasharray="6 4" opacity="0.8" />
                  <circle cx="327" cy="75" r="4" fill="#34d399" filter="url(#neon-glow)" />
                  <circle cx="327" cy="125" r="4" fill="#34d399" filter="url(#neon-glow)" />
                </g>

                <g transform="translate(365, 60)">
                  <circle cx="0" cy="0" r="20" fill="#064e3b" stroke="#10b981" strokeWidth="2" filter="url(#neon-glow)" />
                  <text x="0" y="5" fill="#6ee7b7" fontSize="14" fontWeight="bold" textAnchor="middle">$</text>
                  <text x="0" y="32" fill="#6ee7b7" fontSize="10" fontWeight="bold" textAnchor="middle">CREATOR</text>
                </g>

                <g transform="translate(365, 140)">
                  <circle cx="0" cy="0" r="20" fill="#064e3b" stroke="#10b981" strokeWidth="2" filter="url(#neon-glow)" />
                  <text x="0" y="5" fill="#6ee7b7" fontSize="14" fontWeight="bold" textAnchor="middle">$</text>
                  <text x="0" y="32" fill="#6ee7b7" fontSize="10" fontWeight="bold" textAnchor="middle">CURATOR</text>
                </g>
              </svg>
            </div>

            <div className="mt-auto rounded-[1vw] border border-[#a855f7]/45 bg-[#8b5cf6]/12 px-[1.5vw] py-[1.5vh] flex items-center justify-between gap-[1.5vw]">
              <div>
                <div className="text-[2vw] font-display font-bold text-white">Programmable assets</div>
                <div className="text-[1.5vw] text-[#c4b5fd] mt-[0.2vh]">Owned by people. Used by Agents.</div>
              </div>
              <div className="flex flex-col items-end gap-[0.5vh] text-[1.5vw] font-bold text-[#d8b4fe] tracking-[0.06em]">
                <span>OWNABLE · COMPOSABLE</span>
                <span>PAID PER CALL</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}