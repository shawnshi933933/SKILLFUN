const steps = [
  {
    number: "01",
    label: "BUILD SUPPLY",
    title: "Onboard Skills & Bundles",
    description:
      "Bring more creators and curators onto SkillFun so the platform has a strong, useful supply of Skills and Bundles.",
    action: "Marketing campaigns",
    audience: ["Creators", "Curators"],
    color: "#B4A0FF",
    border: "#4D3C75",
    background: "#1B1727",
  },
  {
    number: "02",
    label: "DRIVE DISTRIBUTION",
    title: "Get Agents on MCP Point",
    description:
      "Use incentive campaigns to get as many agents as possible to load SkillFun’s MCP Point and access the supply.",
    action: "Agent incentive campaigns",
    audience: ["Agents", "MCP Point"],
    color: "#22D3EE",
    border: "#275B61",
    background: "#122124",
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
        <h1 className="mt-[1.2vh] font-display font-bold text-[3.8vw] leading-none tracking-[-0.04em]">
          Supply First. Distribution Next.
        </h1>
        <div className="mt-[1.7vh] text-[1.5vw] leading-[1.45] text-[#8E93AE]">
          A focused two-step plan to bring both sides of the market onto SkillFun.
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[28vh] bottom-[8vh] flex items-stretch">
        {steps.map((step, index) => (
          <div key={step.number} className="contents">
            <div
              className="relative flex-1 overflow-hidden border px-[3vw] py-[4.5vh]"
              style={{ borderColor: step.border, background: step.background }}
            >
              <div
                className="absolute left-0 top-0 bottom-0 w-[0.32vw]"
                style={{ background: step.color }}
              />
              <div className="flex items-center justify-between">
                <div
                  className="font-display font-semibold text-[1.25vw] tracking-[0.18em]"
                  style={{ color: step.color }}
                >
                  {step.label}
                </div>
                <div className="font-display font-bold text-[3.2vw] leading-none text-[#3A3D4E]">
                  {step.number}
                </div>
              </div>

              <h2 className="mt-[4.5vh] max-w-[31vw] font-display font-bold text-[2.65vw] leading-[1.08] tracking-[-0.025em]">
                {step.title}
              </h2>
              <p className="mt-[2.5vh] max-w-[33vw] text-[1.42vw] leading-[1.55] text-[#A5A9C0]">
                {step.description}
              </p>

              <div className="mt-[4vh] flex gap-[0.8vw]">
                {step.audience.map((item) => (
                  <div
                    key={item}
                    className="border px-[1.2vw] py-[0.9vh] font-display font-semibold text-[1.05vw] uppercase tracking-[0.12em]"
                    style={{ borderColor: step.border, color: step.color }}
                  >
                    {item}
                  </div>
                ))}
              </div>

              <div
                className="absolute left-[3vw] right-[3vw] bottom-[4.5vh] border-t pt-[2.2vh]"
                style={{ borderColor: step.border }}
              >
                <div className="text-[1vw] uppercase tracking-[0.16em] text-[#6F748F]">Activation</div>
                <div className="mt-[0.7vh] font-display font-semibold text-[1.55vw]" style={{ color: step.color }}>
                  {step.action}
                </div>
              </div>
            </div>

            {index === 0 && (
              <div className="relative w-[7vw] shrink-0 flex items-center justify-center">
                <div className="absolute left-0 right-0 h-px bg-[linear-gradient(90deg,#8B5CF6,#22D3EE)]" />
                <div className="relative w-[3.5vw] h-[3.5vw] rounded-full border border-[#4A4960] bg-[#0D0F14] flex items-center justify-center font-display text-[1.8vw] text-[#D6D0EE]">
                  →
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}