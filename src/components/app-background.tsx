import React from "react";

type AppBackgroundProps = {
  className?: string;
};

const AppBackground = ({ className }: AppBackgroundProps) => {
  return (
    <div className={className}>
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -top-[20%] -left-[10%] h-[70%] w-[50%] rounded-[100%] bg-blue-500/20 dark:bg-blue-600/10 blur-[120px] mix-blend-normal animate-pulse duration-[8000ms]" />
        <div className="absolute top-[20%] -right-[10%] h-[60%] w-[45%] rounded-[100%] bg-purple-500/20 dark:bg-purple-600/10 blur-[120px] mix-blend-normal animate-pulse duration-[10000ms] delay-700" />
        <div className="absolute -bottom-[20%] left-[20%] h-[60%] w-[60%] rounded-[100%] bg-indigo-500/20 dark:bg-indigo-600/10 blur-[120px] mix-blend-normal animate-pulse duration-[12000ms] delay-1000" />

        <div
          className="absolute inset-0 opacity-[0.15] dark:opacity-[0.05]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "40px 40px",
            maskImage: "radial-gradient(circle at center, black 40%, transparent 80%)",
            WebkitMaskImage: "radial-gradient(circle at center, black 40%, transparent 80%)"
          }}
        />
      </div>
    </div>
  );
};

export default AppBackground;

