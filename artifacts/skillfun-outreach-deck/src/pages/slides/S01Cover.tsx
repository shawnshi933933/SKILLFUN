const base = import.meta.env.BASE_URL;

export default function S01Cover() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#f7f7fb] font-body">
      <img
        src={base + "skillfun-agent-cover-robot-flat.png"}
        crossOrigin="anonymous"
        className="absolute inset-0 w-full h-full object-cover"
        alt="Virtual agent combining Skills into a programmable Bundle"
      />

      <div className="absolute left-[5.5vw] top-[6vh] flex items-center gap-[1vw] z-10">
        <img
          src={base + "logo.png"}
          crossOrigin="anonymous"
          className="w-[3.8vw] h-[3.8vw] rounded-[1vw]"
          alt="SkillFun logo"
        />
        <div className="font-display font-bold text-[2.1vw] tracking-[-0.03em]">SkillFun</div>
      </div>

      <div className="absolute left-[5.5vw] top-[24vh] w-[44vw] z-10">
        <div className="text-primary font-display font-semibold text-[1.5vw] tracking-[0.18em] uppercase">
          AI Skill Economy
        </div>
        <h1 className="font-display font-bold text-[6.4vw] leading-[0.94] tracking-[-0.05em] mt-[2vh]">
          SkillFun
        </h1>
        <div className="font-display font-semibold text-[3.3vw] leading-[1.08] mt-[3vh] text-[#292934]">
          <div>A Skill is a</div>
          <div>Programmable Asset</div>
        </div>
        <p className="text-[1.8vw] text-muted mt-[4vh] tracking-[0.06em]">
          Discover. Own. Bundle. Earn.
        </p>
      </div>

      <div className="absolute bottom-[6vh] left-[5.5vw] flex gap-[1vw] z-10">
        <span className="px-[1.4vw] py-[0.8vh] rounded-full bg-white/80 border border-[#dedce8] text-[1.5vw] font-medium">
          ERC-7857
        </span>
        <span className="px-[1.4vw] py-[0.8vh] rounded-full bg-white/80 border border-[#dedce8] text-[1.5vw] font-medium">
          MCP
        </span>
        <span className="px-[1.4vw] py-[0.8vh] rounded-full bg-white/80 border border-[#dedce8] text-[1.5vw] font-medium">
          x402
        </span>
      </div>
    </div>
  );
}