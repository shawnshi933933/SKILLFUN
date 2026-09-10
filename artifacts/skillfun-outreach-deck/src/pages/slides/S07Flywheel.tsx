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

      <div className="absolute left-[50vw] top-[27vh] z-[5] w-[43vw] h-[64vh]">
        <svg
          viewBox="0 0 900 640"
          className="absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          <defs>
            <marker id="purpleArrow" markerWidth="14" markerHeight="14" refX="11" refY="7" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M 0 0 L 14 7 L 0 14 Z" fill="#8a5cff" />
            </marker>
            <marker id="cyanArrow" markerWidth="14" markerHeight="14" refX="11" refY="7" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M 0 0 L 14 7 L 0 14 Z" fill="#24c8ef" />
            </marker>
            <radialGradient id="bundleGlow" cx="38%" cy="32%" r="70%">
              <stop offset="0%" stopColor="#56309d" stopOpacity="0.95" />
              <stop offset="56%" stopColor="#291458" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#130b2a" stopOpacity="0.96" />
            </radialGradient>
          </defs>

          <path
            d="M 456 88 C 318 76 198 168 190 304 C 180 443 289 520 442 524 C 561 527 651 469 687 382"
            fill="none"
            stroke="#8a5cff"
            strokeWidth="3"
            strokeDasharray="12 10"
            markerEnd="url(#purpleArrow)"
            opacity="0.85"
          />
          <path
            d="M 491 87 C 633 96 726 196 722 317 C 719 421 654 503 547 549"
            fill="none"
            stroke="#24c8ef"
            strokeWidth="3"
            strokeDasharray="12 10"
            markerEnd="url(#cyanArrow)"
            opacity="0.95"
          />
          <path
            d="M 449 527 C 479 542 503 548 541 550"
            fill="none"
            stroke="#8a5cff"
            strokeWidth="3"
            strokeDasharray="12 10"
            markerEnd="url(#purpleArrow)"
            opacity="0.8"
          />
          <circle cx="458" cy="320" r="132" fill="url(#bundleGlow)" stroke="#7040ce" strokeWidth="2" />
          <circle cx="458" cy="320" r="147" fill="none" stroke="#7b4dd2" strokeWidth="1" opacity="0.22" />
        </svg>

        <div className="absolute left-[50%] top-0 z-10 w-[14vw] -translate-x-1/2 rounded-[0.9vw] bg-[#171927]/95 border border-[#3e4164] px-[0.8vw] py-[1.25vh] text-center">
          <div className="font-display font-semibold text-[1.65vw] text-[#aeb0c6]">Curators</div>
          <div className="text-[1.5vw] text-[#777b91] mt-[0.25vh]">Bundle & Earn</div>
        </div>

        <div className="absolute left-[50%] top-[29%] z-10 w-[13.5vw] h-[13.5vw] -translate-x-1/2 rounded-full flex items-center justify-center">
          <div className="text-center">
            <div className="font-display font-bold text-[2.7vw] text-[#955aff]">Bundle</div>
            <div className="text-[1.5vw] text-[#77718a] mt-[0.5vh]">distribution hub</div>
          </div>
        </div>

        <div className="absolute left-0 top-[39%] z-10 w-[11.5vw] rounded-[0.9vw] bg-[#171729]/95 border border-[#4f3e78] px-[0.7vw] py-[1.4vh] text-center">
          <div className="font-display font-semibold text-[1.6vw] text-[#aa8bf2]">Stakers</div>
          <div className="text-[1.5vw] text-[#77758c] mt-[0.3vh]">Back & Signal</div>
        </div>

        <div className="absolute right-0 top-[39%] z-10 w-[11.5vw] rounded-[0.9vw] bg-[#10262e]/95 border border-[#176076] px-[0.7vw] py-[1.4vh] text-center">
          <div className="font-display font-semibold text-[1.6vw] text-[#32c6ed]">Agents</div>
          <div className="text-[1.5vw] text-[#6d8790] mt-[0.3vh]">Invoke & Pay</div>
        </div>

        <div className="absolute left-[50%] bottom-0 z-10 w-[17vw] -translate-x-1/2 rounded-[0.9vw] bg-[#0d252d]/95 border border-[#14576a] px-[1.2vw] py-[1.35vh] text-center">
          <div className="font-display font-semibold text-[1.65vw] text-[#2dc7ee]">Revenue Split</div>
        </div>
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