const stages = [
  {
    number: "01",
    title: "Curate Supply",
    line: "Onboard strong creators",
    detail: "Package high-utility starter Bundles",
    color: "#B4A0FF",
    border: "#4D3C75",
    bg: "#1B1727",
  },
  {
    number: "02",
    title: "Secure Distribution",
    line: "Embed where agents start",
    detail: "Frameworks · wallets · ecosystems",
    color: "#8B5CF6",
    border: "#523D89",
    bg: "#191622",
  },
  {
    number: "03",
    title: "Convert Usage",
    line: "One-click MCP connection",
    detail: "x402 pay-per-call + launch incentives",
    color: "#22D3EE",
    border: "#275B61",
    bg: "#122124",
  },
  {
    number: "04",
    title: "Compound Demand",
    line: "Read invocation signals",
    detail: "Build what agents ask for next",
    color: "#7DE9DD",
    border: "#315E5B",
    bg: "#13201F",
  },
];

export default function S09GTM() {
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0D0F14] font-body text-[#F0F0F8]">
      <div className="absolute left-0 top-0 bottom-0 w-[0.35vw] bg-primary" />
      <div className="absolute top-0 left-0 right-0 h-[0.15vh] bg-[linear-gradient(90deg,#6D35F2,#22D3EE,transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_68%_at_54%_57%,rgba(109,53,242,0.13),transparent_70%)]" />

      <div className="absolute left-[6vw] right-[6vw] top-[6.5vh]">
        <div className="text-[#22D3EE] font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase">
          Go to Market
        </div>
        <h1 className="mt-[1.2vh] whitespace-nowrap font-display font-bold text-[3.45vw] leading-none tracking-[-0.04em]">
          Win Supply. Embed Distribution. Compound Demand.
        </h1>
        <div className="mt-[1.6vh] text-[1.5vw] leading-[1.45] text-[#8E93AE]">
          Start narrow with high-value workflows, then let real usage reveal the next market.
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[29vh] h-[38vh]">
        <div className="absolute left-[3vw] right-[3vw] top-[12vh] h-[0.16vh] bg-[linear-gradient(90deg,#8B5CF6,#22D3EE)] opacity-70" />
        <div className="relative grid grid-cols-4 gap-[1.4vw] h-full">
          {stages.map((stage, index) => (
            <div
              key={stage.number}
              className="relative border px-[1.6vw] pt-[3vh] pb-[2.5vh]"
              style={{ borderColor: stage.border, background: stage.bg }}
            >
              <div
                className="absolute -top-[2.2vw] left-[1.5vw] w-[4.4vw] h-[4.4vw] flex items-center justify-center font-display font-bold text-[1.5vw]"
                style={{ background: stage.color, color: index < 2 ? "#F6F2FF" : "#082325" }}
              >
                {stage.number}
              </div>
              <div className="absolute top-[2.5vh] right-[1.4vw] text-[1.1vw] text-[#62677F] uppercase tracking-[0.16em]">
                Phase
              </div>
              <div className="mt-[6vh] whitespace-nowrap font-display font-bold text-[1.65vw] leading-none" style={{ color: stage.color }}>
                {stage.title}
              </div>
              <div className="mt-[2.3vh] font-display font-semibold text-[1.55vw] leading-[1.3]">
                {stage.line}
              </div>
              <div className="mt-[1vh] text-[1.4vw] leading-[1.45] text-[#7B7F9E]">
                {stage.detail}
              </div>
              {index < stages.length - 1 && (
                <div className="absolute -right-[1.15vw] top-[10.7vh] z-10 w-[2.2vw] h-[2.2vw] bg-[#0D0F14] border border-[#474A5C] rounded-full flex items-center justify-center text-[1.35vw] text-[#B4A0FF]">
                  →
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] bottom-[7vh] h-[16vh] flex items-center">
        <div className="w-[22vw] h-full border-l-[0.28vw] border-primary bg-[#171922] px-[1.8vw] flex flex-col justify-center">
          <div className="font-display font-semibold text-[1.35vw] uppercase tracking-[0.16em] text-[#B4A0FF]">
            Beachhead
          </div>
          <div className="mt-[1vh] font-display font-bold text-[1.6vw] leading-[1.2]">Start with proven workflows</div>
        </div>
        <div className="w-[5vw] text-center text-[2vw] text-[#5C5473]">→</div>
        <div className="flex-1 h-full border border-[#275B61] bg-[#112022] px-[2.2vw] flex items-center">
          <div>
            <div className="font-display font-semibold text-[1.35vw] uppercase tracking-[0.16em] text-[#22D3EE]">
              Growth loop
            </div>
            <div className="mt-[0.7vh] font-display font-bold text-[1.9vw]">
              Real usage reveals what to build next.
            </div>
            <div className="mt-[0.5vh] text-[1.35vw] text-[#78A9AA]">
              More calls → clearer demand → new Skills, Bundles, and products.
            </div>
          </div>
          <div className="ml-auto pl-[2vw] font-display font-bold text-[4vw] text-[#22D3EE]">↻</div>
        </div>
      </div>
    </div>
  );
}