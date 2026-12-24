"use client";

export function DossierStrip({
  name,
  summary,
  reasonCodes,
  selected = false,
  onSelect,
  onOpenReason,
  actionSlot,
}: {
  name: string;
  summary: string;
  reasonCodes: Array<{ label: string; skillId?: string }>;
  selected?: boolean;
  onSelect?: () => void;
  onOpenReason?: (skillId: string) => void;
  actionSlot?: React.ReactNode;
}) {
  return (
    <article
      className={`studio-card hover-lift p-5 transition-all animate-stagger-in ${
        selected
          ? "border-[#1E4D3B] ring-2 ring-[#1E4D3B]/15 bg-white"
          : ""
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onSelect}
            className="text-[20px] font-bold text-[#15201A] text-left hover:text-[#1E4D3B] cursor-pointer transition-colors"
          >
            {name}
          </button>
          <p className="mt-1 text-[16px] text-[#5C6860]">{summary}</p>
        </div>
        {actionSlot}
      </div>
      <div className="mt-3.5 flex flex-wrap gap-2">
        {reasonCodes.map((rc, i) =>
          rc.skillId && onOpenReason ? (
            <button
              key={i}
              type="button"
              onClick={() => onOpenReason(rc.skillId!)}
              className="font-mono-proof text-[14px] px-3 py-1 rounded-full bg-[#F5F6FA] border border-[#DDE1EC] text-[#15201A] hover:border-[#1E4D3B] hover:text-[#1E4D3B] cursor-pointer transition-colors"
            >
              {rc.label}
            </button>
          ) : (
            <span
              key={i}
              className="font-mono-proof text-[14px] px-3 py-1 rounded-full bg-[#F5F6FA] border border-[#DDE1EC] text-[#15201A]"
            >
              {rc.label}
            </span>
          )
        )}
      </div>
    </article>
  );
}
