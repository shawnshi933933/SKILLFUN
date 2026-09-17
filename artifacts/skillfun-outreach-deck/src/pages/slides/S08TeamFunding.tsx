const members = [
  {
    name: "Marshall",
    role: "Founder",
    color: "#22D3EE",
    bullets: [
      "Seasoned Entrepreneur",
      "Quantitative Hedge Fund Partner",
      "UBS Global AM",
      "TED Talk Speaker",
    ],
  },
  {
    name: "appoipp",
    role: "Product Manager",
    color: "#B4A0FF",
    bio: "AI and Web3 product leader experienced in planning, designing, and launching complex technical products. Aligns user needs, roadmaps, and cross-functional teams into scalable product experiences.",
  },
  {
    name: "Steve",
    role: "Head of BD",
    color: "#D98A72",
    bio: "Leads ecosystem partnerships, strategic expansion, and commercialization across AI and Web3. Builds long-term relationships across chains, AI teams, developer communities, and investors to drive integrations and market entry.",
  },
  {
    name: "Shawn",
    role: "Dev",
    color: "#7DB9AE",
    bio: "Full-stack and Web3 engineer building SkillFun’s agent-native stack—from Skill NFTs and encrypted execution to MCP delivery and x402 payments. Turns protocol infrastructure into secure, usable products.",
  },
];

export default function S08TeamFunding() {
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0D0F14] font-body text-[#F0F0F8]">
      <div className="absolute left-0 top-0 bottom-0 w-[0.35vw] bg-primary" />
      <div className="absolute top-0 left-0 right-0 h-[0.15vh] bg-[linear-gradient(90deg,#6D35F2,#22D3EE,transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_65%_at_70%_48%,rgba(109,53,242,0.13),transparent_68%)]" />

      <div className="absolute left-[6vw] right-[6vw] top-[5.5vh]">
        <div className="text-[#22D3EE] font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase">
          Team &amp; Funding
        </div>
        <div className="mt-[1vh] flex items-end justify-between">
          <div>
            <h1 className="font-display font-bold text-[3.8vw] leading-none tracking-[-0.04em]">
              Built to Take Skills to Market
            </h1>
            <p className="mt-[1.4vh] text-[1.55vw] text-[#9DA3C8]">
              Product, engineering, capital, and partnerships under one team.
            </p>
          </div>
          <div className="mb-[0.3vh] text-[1.3vw] text-[#6F748F] uppercase tracking-[0.18em]">
            Core team
          </div>
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[24vh] h-[54vh] grid grid-cols-2 grid-rows-2 gap-[1.4vw]">
        {members.map((member, index) => (
          <div
            key={member.name}
            className="relative overflow-hidden border bg-[#151720] px-[2vw] py-[2.2vh]"
            style={{ borderColor: index === 0 ? "#3C4B55" : "#343746" }}
          >
            <div
              className="absolute left-0 top-0 bottom-0 w-[0.3vw]"
              style={{ background: member.color }}
            />
            <div className="absolute right-[1.5vw] top-[1.8vh] font-display text-[1.15vw] font-semibold text-[#666B82]">
              0{index + 1}
            </div>

            <div className="flex items-baseline gap-[1.2vw] pr-[3vw]">
              <div className="font-display font-bold text-[2.1vw] leading-none">{member.name}</div>
              <div
                className="font-display font-semibold text-[1.15vw] uppercase tracking-[0.14em]"
                style={{ color: member.color }}
              >
                {member.role}
              </div>
            </div>

            <div className="mt-[1.5vh] h-px bg-[#303342]" />

            {member.bullets ? (
              <div className="mt-[1.4vh] grid grid-cols-2 gap-x-[1.2vw] gap-y-[0.8vh]">
                {member.bullets.map((item) => (
                  <div key={item} className="flex items-start gap-[0.7vw]">
                    <div
                      className="mt-[0.65vh] w-[0.38vw] h-[0.38vw] rounded-full shrink-0"
                      style={{ background: member.color }}
                    />
                    <div className="font-display font-semibold text-[1.3vw] leading-[1.35] text-[#D7D8E4]">
                      {item}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-[1.5vh] max-w-[38vw] text-[1.25vw] leading-[1.45] text-[#9DA3C8]">
                {member.bio}
              </p>
            )}
          </div>
        ))}
      </div>

      <div className="absolute left-[6vw] right-[6vw] bottom-[4.5vh] h-[12vh] border border-[#4D3C75] bg-[#191522] flex items-center px-[2.4vw]">
        <div className="text-[#B4A0FF] font-display font-semibold text-[1.25vw] tracking-[0.18em] uppercase">
          Funding
        </div>
        <div className="ml-[2.5vw] font-display font-bold text-[3.7vw] leading-none">$1M</div>
        <div className="ml-[2vw] w-[0.1vw] h-[5vh] bg-[#40364E]" />
        <div className="ml-[2vw]">
          <div className="font-display font-semibold text-[1.75vw]">Backed by individual investors</div>
          <div className="mt-[0.4vh] text-[1.35vw] text-[#7B7F9E]">Capital to build the Skill economy’s demand layer.</div>
        </div>
        <div className="ml-auto w-[5vw] h-[5vw] border border-[#593FA0] rounded-full flex items-center justify-center">
          <div className="w-[1.8vw] h-[1.8vw] bg-primary rotate-45" />
        </div>
      </div>
    </div>
  );
}