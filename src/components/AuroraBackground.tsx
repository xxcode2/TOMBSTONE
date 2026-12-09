export default function AuroraBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="aurora-blob left-[8%] top-[-10%] h-72 w-72 bg-spectral/25" />
      <div
        className="aurora-blob right-[5%] top-[30%] h-80 w-80 bg-alive/10"
        style={{ animationDelay: "-8s" }}
      />
      <div
        className="aurora-blob bottom-[-5%] left-[35%] h-64 w-64 bg-dead/10"
        style={{ animationDelay: "-16s" }}
      />
    </div>
  );
}
