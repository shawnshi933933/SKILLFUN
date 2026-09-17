import marshallAvatar from "@assets/generated_images/skillfun-team-marshall.png";
import appoippAvatar from "@assets/generated_images/skillfun-team-appoipp.png";
import steveAvatar from "@assets/generated_images/skillfun-team-steve.png";
import shawnAvatar from "@assets/generated_images/skillfun-team-shawn.png";

const members = [
  { name: "Marshall", role: "BD", image: marshallAvatar, color: "#22D3EE", glow: "rgba(34,211,238,0.2)" },
  { name: "appoipp", role: "Leader", image: appoippAvatar, color: "#B4A0FF", glow: "rgba(139,92,246,0.24)" },
  { name: "Steve", role: "Marketing", image: steveAvatar, color: "#FB8B6B", glow: "rgba(251,139,107,0.2)" },
  { name: "Shawn", role: "Product", image: shawnAvatar, color: "#7DE9DD", glow: "rgba(125,233,221,0.2)" },
];

export default function S08TeamFunding() {
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0D0F14] font-body text-[#F0F0F8]">
      <div className="absolute left-0 top-0 bottom-0 w-[0.35vw] bg-primary" />
      <div className="absolute top-0 left-0 right-0 h-[0.15vh] bg-[linear-gradient(90deg,#6D35F2,#22D3EE,transparent)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_65%_at_70%_48%,rgba(109,53,242,0.13),transparent_68%)]" />

      <div className="absolute left-[6vw] right-[6vw] top-[6.5vh]">
        <div className="text-[#22D3EE] font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase">
          Team &amp; Funding
        </div>
        <div className="mt-[1.2vh] flex items-end justify-between">
          <div>
            <h1 className="font-display font-bold text-[4.2vw] leading-none tracking-[-0.04em]">
              Built to Take Skills to Market
            </h1>
            <p className="mt-[1.8vh] text-[1.7vw] text-[#9DA3C8]">
              Four operators across partnerships, leadership, distribution, and product.
            </p>
          </div>
          <div className="mb-[0.5vh] text-[1.4vw] text-[#6F748F] uppercase tracking-[0.18em]">
            Core team
          </div>
        </div>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[27vh] h-[45vh] grid grid-cols-4 gap-[1.5vw]">
        {members.map((member, index) => (
          <div
            key={member.name}
            className="relative overflow-hidden border bg-[#151720]"
            style={{ borderColor: index === 1 ? "#60459C" : "#343746" }}
          >
            <div
              className="absolute inset-x-0 top-0 h-[29vh]"
              style={{
                background: `radial-gradient(circle at 50% 55%, ${member.glow}, transparent 68%)`,
              }}
            />
            <img
              src={member.image}
              alt=""
              className="relative w-full h-[29vh] object-cover object-center"
            />
            <div
              className="absolute left-0 top-0 w-[0.32vw] h-[29vh]"
              style={{ background: member.color }}
            />
            <div className="absolute right-[1.1vw] top-[1.5vh] font-display text-[1.2vw] font-semibold text-[#70758D]">
              0{index + 1}
            </div>
            <div className="absolute left-[1.5vw] right-[1.5vw] bottom-[2.5vh]">
              <div className="font-display font-bold text-[2.2vw] leading-none">{member.name}</div>
              <div
                className="mt-[1vh] font-display font-semibold text-[1.45vw] uppercase tracking-[0.14em]"
                style={{ color: member.color }}
              >
                {member.role}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="absolute left-[6vw] right-[6vw] bottom-[6vh] h-[14vh] border border-[#4D3C75] bg-[#191522] flex items-center px-[2.4vw]">
        <div className="text-[#B4A0FF] font-display font-semibold text-[1.35vw] tracking-[0.18em] uppercase">
          Funding
        </div>
        <div className="ml-[3vw] font-display font-bold text-[4.2vw] leading-none">$1M</div>
        <div className="ml-[2vw] w-[0.1vw] h-[6vh] bg-[#40364E]" />
        <div className="ml-[2vw]">
          <div className="font-display font-semibold text-[2vw]">Backed by individual investors</div>
          <div className="mt-[0.6vh] text-[1.5vw] text-[#7B7F9E]">Capital to build the Skill economy’s demand layer.</div>
        </div>
        <div className="ml-auto w-[6vw] h-[6vw] border border-[#593FA0] rounded-full flex items-center justify-center">
          <div className="w-[2.2vw] h-[2.2vw] bg-primary rotate-45" />
        </div>
      </div>
    </div>
  );
}