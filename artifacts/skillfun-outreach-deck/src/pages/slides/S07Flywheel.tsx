import flywheelReference from "@assets/image_1789025627535.png";

const base = import.meta.env.BASE_URL;

export default function S07Flywheel() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#090a11] text-white font-body">
      <img
        src={flywheelReference}
        crossOrigin="anonymous"
        className="absolute inset-0 w-full h-full object-cover opacity-30 blur-[0.35vw] scale-[1.03]"
        alt=""
      />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(8,9,16,0.98)_0%,rgba(8,9,16,0.94)_38%,rgba(8,9,16,0.42)_64%,rgba(8,9,16,0.24)_100%)]" />
      <div className="absolute left-[0vw] top-0 bottom-0 w-[46vw] bg-[linear-gradient(90deg,#090a11_0%,#090a11_76%,rgba(9,10,17,0)_100%)]" />

      <div className="absolute left-[4vw] top-[5.5vh] z-10 w-[43vw]">
        <div className="font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase text-[#37c9f1]">
          Growth model
        </div>
        <div className="font-display font-bold text-[4.8vw] leading-[0.9] tracking-[-0.045em] mt-[2vh]">
          <div>Economic</div>
          <div>Flywheel</div>
        </div>
        <div className="mt-[3vh] text-[1.6vw] leading-[1.35] text-[#a7a9bb]">
          The Bundle layer is the engine — Skills are its fuel.
        </div>

        <div className="mt-[4.5vh] space-y-[2.7vh]">
          <div className="relative pl-[1.4vw]">
            <span className="absolute left-0 top-[0.65vw] w-[0.42vw] h-[0.42vw] rounded-full bg-[#8a5cff]" />
            <div className="font-display font-semibold text-[1.85vw]">Creators mint Skills</div>
            <div className="text-[1.5vw] text-[#818496] mt-[0.35vh]">
              Curators bundle them — no ownership required
            </div>
          </div>
          <div className="relative pl-[1.4vw]">
            <span className="absolute left-0 top-[0.65vw] w-[0.42vw] h-[0.42vw] rounded-full bg-[#8a5cff]" />
            <div className="font-display font-semibold text-[1.85vw]">Quality Bundles emerge</div>
            <div className="text-[1.5vw] text-[#818496] mt-[0.35vh]">
              Stakers back them, amplifying the discovery signal
            </div>
          </div>
          <div className="relative pl-[1.4vw]">
            <span className="absolute left-0 top-[0.65vw] w-[0.42vw] h-[0.42vw] rounded-full bg-[#24c8ef]" />
            <div className="font-display font-semibold text-[1.85vw]">Agents invoke via one endpoint</div>
            <div className="text-[1.5vw] text-[#818496] mt-[0.35vh]">
              Fees split across Curator, Staker, Creator, Owner
            </div>
          </div>
          <div className="relative pl-[1.4vw]">
            <span className="absolute left-0 top-[0.65vw] w-[0.42vw] h-[0.42vw] rounded-full bg-white" />
            <div className="font-display font-semibold text-[1.85vw]">Higher yields attract more Curators</div>
            <div className="text-[1.5vw] text-[#818496] mt-[0.35vh]">
              Richer Bundles → more Agents → flywheel accelerates
            </div>
          </div>
        </div>
      </div>

      <div className="absolute left-[53.5vw] top-[12vh] z-10 font-display font-bold text-[2vw] tracking-[0.02em] text-[#8957ff]">
        SKILL NFT
      </div>

      <div className="absolute left-[68.5vw] top-[8.5vh] z-10 w-[9.5vw] rounded-[0.75vw] bg-[#19162a]/95 border border-[#4b327d] px-[0.6vw] py-[1.2vh] text-center">
        <div className="font-display font-semibold text-[1.5vw] text-[#a276ff]">Creator</div>
        <div className="text-[1.5vw] text-[#858098] mt-[0.2vh]">Mint Skills</div>
      </div>
      <div className="absolute left-[79vw] top-[8.5vh] z-10 w-[9.5vw] rounded-[0.75vw] bg-[#19162a]/95 border border-[#4b327d] px-[0.6vw] py-[1.2vh] text-center">
        <div className="font-display font-semibold text-[1.5vw] text-[#a276ff]">Owner</div>
        <div className="text-[1.5vw] text-[#858098] mt-[0.2vh]">Set Price</div>
      </div>

      <div className="absolute left-[71.7vw] top-[21vh] z-10 text-center">
        <div className="text-[1.5vw] text-[#6f6788]">feeds into Bundle</div>
        <div className="font-display text-[2vw] text-[#7760b6] leading-none mt-[0.2vh]">↓</div>
      </div>

      <div className="absolute left-[66vw] top-[27vh] z-10 w-[14vw] rounded-[0.9vw] bg-[#171927]/95 border border-[#3e4164] px-[0.8vw] py-[1.3vh] text-center">
        <div className="font-display font-semibold text-[1.65vw] text-[#aeb0c6]">Curators</div>
        <div className="text-[1.5vw] text-[#777b91] mt-[0.3vh]">Bundle & Earn</div>
      </div>

      <svg
        viewBox="0 0 1000 700"
        className="absolute left-[51vw] top-[27vh] z-[5] w-[45vw] h-[63vh]"
        aria-hidden="true"
      >
        <ellipse cx="505" cy="340" rx="285" ry="230" fill="none" stroke="#8d68e6" strokeWidth="3" strokeDasharray="10 10" opacity="0.75" />
        <path d="M 756 225 C 862 315, 847 466, 704 545" fill="none" stroke="#20bde7" strokeWidth="3" strokeDasharray="11 11" opacity="0.9" />
        <path d="M 698 545 l 25 -4 l -13 22 z" fill="#20bde7" opacity="0.9" />
        <path d="M 302 500 C 205 414, 199 283, 290 206" fill="none" stroke="#8d68e6" strokeWidth="3" strokeDasharray="10 10" opacity="0.8" />
      </svg>

      <div className="absolute left-[68.5vw] top-[45vh] z-10 w-[13vw] h-[13vw] rounded-full bg-[radial-gradient(circle_at_35%_30%,#4b2b8e_0%,#25134f_48%,#150d30_100%)] border border-[#7c4de0] flex items-center justify-center shadow-[0_0_6vw_rgba(102,54,216,0.5)]">
        <div className="text-center">
          <div className="font-display font-bold text-[2.7vw] text-[#955aff]">Bundle</div>
          <div className="text-[1.5vw] text-[#77718a] mt-[0.5vh]">distribution hub</div>
        </div>
      </div>

      <div className="absolute left-[52vw] top-[50vh] z-10 w-[11.5vw] rounded-[0.9vw] bg-[#171729]/95 border border-[#4f3e78] px-[0.7vw] py-[1.4vh] text-center">
        <div className="font-display font-semibold text-[1.6vw] text-[#aa8bf2]">Stakers</div>
        <div className="text-[1.5vw] text-[#77758c] mt-[0.3vh]">Back & Signal</div>
      </div>

      <div className="absolute right-[4.2vw] top-[50vh] z-10 w-[11.5vw] rounded-[0.9vw] bg-[#10262e]/95 border border-[#176076] px-[0.7vw] py-[1.4vh] text-center">
        <div className="font-display font-semibold text-[1.6vw] text-[#32c6ed]">Agents</div>
        <div className="text-[1.5vw] text-[#6d8790] mt-[0.3vh]">Invoke & Pay</div>
      </div>

      <div className="absolute left-[64.5vw] top-[82vh] z-10 w-[17vw] rounded-[0.9vw] bg-[#0d252d]/95 border border-[#14576a] px-[1.2vw] py-[1.2vh] text-center">
        <div className="font-display font-semibold text-[1.65vw] text-[#2dc7ee]">Revenue Split</div>
        <div className="text-[1.5vw] text-[#69848d] mt-[0.2vh]">ERC-7853 auto-settle</div>
      </div>

      <div className="absolute right-[3.2vw] bottom-[3.3vh] z-20 flex items-center gap-[1vw]">
        <div className="text-right">
          <div className="font-display font-bold text-[1.8vw]">skillfun.ai</div>
          <div className="text-[1.5vw] text-[#8d8b9b]">Scan to explore</div>
        </div>
        <div className="w-[5.8vw] h-[5.8vw] rounded-[0.7vw] bg-white p-[0.4vw]">
          <img
            src={base + "skillfun-qr.png"}
            crossOrigin="anonymous"
            className="w-full h-full"
            alt="QR code"
          />
        </div>
      </div>
    </div>
  );
}