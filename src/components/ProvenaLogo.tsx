export function ProvenaLogoMark({
  className = "w-8 h-8",
  variant = "filled",
}: {
  className?: string;
  variant?: "filled" | "mono-dark" | "mono-light";
}) {
  const bg =
    variant === "filled"
      ? "#1E4D3B"
      : variant === "mono-dark"
        ? "#15201A"
        : "#F6F4EE";
  const glyph = variant === "mono-light" ? "#15201A" : "#F6F4EE";
  const datum =
    variant === "filled"
      ? "#C27824"
      : variant === "mono-light"
        ? "#1E4D3B"
        : "#F6F4EE";

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="Provena logo"
    >
      <rect width="32" height="32" rx="7" fill={bg} />
      {/* Anchored P monogram: vertical ledger spine + geometric bowl */}
      <path
        d="M7 7.2C7 6.53726 7.53726 6 8.2 6H18.75C22.2018 6 25 8.79822 25 12.25C25 15.7018 22.2018 18.5 18.75 18.5H11.5V24.8C11.5 25.4627 10.9627 26 10.3 26H8.2C7.53726 26 7 25.4627 7 24.8V7.2ZM11.5 10V14.5H18.75C19.9926 14.5 21 13.4926 21 12.25C21 11.0074 19.9926 10 18.75 10H11.5Z"
        fill={glyph}
        fillRule="evenodd"
        clipRule="evenodd"
      />
      {/* Baseline proof datum: stored evidence anchoring the claim */}
      <rect x="15" y="22" width="10" height="4" rx="1" fill={datum} />
    </svg>
  );
}

export function ProvenaLogo({
  markClassName = "w-8 h-8",
  textClassName = "text-[20px] font-extrabold tracking-tight text-[#15201A]",
  showWordmark = true,
  variant = "filled",
}: {
  markClassName?: string;
  textClassName?: string;
  showWordmark?: boolean;
  variant?: "filled" | "mono-dark" | "mono-light";
}) {
  return (
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <ProvenaLogoMark className={markClassName} variant={variant} />
      {showWordmark && <span className={textClassName}>Provena</span>}
    </span>
  );
}
