export default function S03Encryption() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#0D0F14] font-body text-[#F0F0F8]">
      <div className="absolute left-0 top-0 bottom-0 w-[0.35vw] bg-primary" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_70%_at_66%_50%,rgba(109,53,242,0.16),transparent_68%)]" />
      <div className="absolute left-[6vw] top-[7vh] right-[6vw]">
        <div className="text-[#22D3EE] font-display font-semibold text-[1.5vw] tracking-[0.2em] uppercase">
          Confidential execution
        </div>
        <h1 className="font-display font-bold text-[3.9vw] leading-[1.02] tracking-[-0.04em] mt-[1.4vh] max-w-[88vw]">
          Content Stays Private While Agents Use It
        </h1>
        <p className="text-[#9DA3C8] text-[1.8vw] leading-[1.4] mt-[2vh] max-w-[80vw]">
          Encrypted at rest. Decrypted and executed only inside a trusted environment.
        </p>
      </div>

      <div className="absolute left-[6vw] right-[6vw] top-[35vh] h-[43vh] flex items-center">
        <div className="w-[20vw] h-[23vh] border border-[#45485A] bg-[#171922] flex flex-col justify-center px-[2vw]">
          <div className="font-display font-bold text-[2vw]">Encrypted Skill</div>
          <div className="text-[#7B7F9E] text-[1.5vw] mt-[1vh]">Source remains protected</div>
          <div className="mt-[2.6vh] h-[0.7vh] bg-[#343746] overflow-hidden">
            <div className="h-full w-[72%] bg-primary" />
          </div>
        </div>

        <div className="w-[8vw] flex items-center">
          <div className="h-[0.15vh] flex-1 bg-[#6D35F2]" />
          <div className="text-primary text-[2.1vw] leading-none">→</div>
        </div>

        <div className="relative w-[34vw] h-[39vh] border-[0.15vw] border-[#8B5CF6] bg-[#181522] px-[2.4vw] py-[3.8vh]">
          <div className="absolute -top-[2.2vh] left-[2vw] px-[1vw] bg-[#0D0F14] text-[#B4A0FF] font-display font-semibold text-[1.5vw] tracking-[0.12em] uppercase">
            TEE secure boundary
          </div>
          <div className="absolute inset-[1vw] border border-dashed border-[#4E426B]" />
          <div className="relative z-10">
            <div className="font-display font-bold text-[2.5vw] leading-none">Private Compute</div>
            <div className="mt-[4vh] flex gap-[2vw]">
              <div className="w-[13.5vw]">
                <div className="w-[3.2vw] h-[3.2vw] bg-primary flex items-center justify-center font-display font-bold text-[1.5vw]">01</div>
                <div className="font-display font-semibold text-[1.7vw] mt-[1.4vh]">Decrypt inside TEE</div>
                <div className="text-[#7B7F9E] text-[1.5vw] mt-[0.6vh]">Plaintext stays inside</div>
              </div>
              <div className="w-[13.5vw]">
                <div className="w-[3.2vw] h-[3.2vw] bg-[#28243A] text-[#B4A0FF] flex items-center justify-center font-display font-bold text-[1.5vw]">02</div>
                <div className="font-display font-semibold text-[1.7vw] mt-[1.4vh]">Execute the Skill</div>
                <div className="text-[#7B7F9E] text-[1.5vw] mt-[0.6vh]">Release approved output</div>
              </div>
            </div>
          </div>
        </div>

        <div className="w-[8vw] flex items-center">
          <div className="h-[0.15vh] flex-1 bg-[#22D3EE]" />
          <div className="text-[#22D3EE] text-[2.1vw] leading-none">→</div>
        </div>

        <div className="w-[18vw] h-[23vh] border border-[#275B61] bg-[#122124] flex flex-col justify-center px-[2vw]">
          <div className="font-display font-bold text-[2vw] text-[#D8FFFA]">Useful Output</div>
          <div className="text-[#78A9AA] text-[1.5vw] mt-[1vh]">Capability without exposure</div>
          <div className="mt-[2.6vh] text-[#22D3EE] font-display font-semibold text-[1.6vw]">Usable, not visible</div>
        </div>
      </div>

      <div className="absolute left-[6vw] bottom-[6vh] flex gap-[1vw]">
        <div className="px-[1.4vw] py-[1.1vh] border border-[#3C3F50] bg-[#171922] text-[1.5vw] font-semibold">Encrypted storage</div>
        <div className="px-[1.4vw] py-[1.1vh] border border-[#4D3C75] bg-[#1B1727] text-[1.5vw] font-semibold text-[#B4A0FF]">TEE execution</div>
        <div className="px-[1.4vw] py-[1.1vh] border border-[#275B61] bg-[#122124] text-[1.5vw] font-semibold text-[#7DE9DD]">Output-only access</div>
      </div>
    </div>
  );
}