import flywheelSlide from "@assets/image_1789027003537.png";

export default function S07Flywheel() {
  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#090a11]">
      <img
        src={flywheelSlide}
        crossOrigin="anonymous"
        className="absolute inset-0 w-full h-full object-cover"
        alt="SkillFun Economic Flywheel"
      />
    </div>
  );
}