"use client";

export interface ScorecardData {
  role: string;
  aptitude: { score: number; max: number };
  machine: { score: number; max: number };
  interview: { score: number; max: number };
  lostByTopic: Array<{ topic: string; lost: number; outOf: number }>;
  remark: string;
  previousTotal?: number;
}

export function Scorecard({
  data,
  onWhy,
}: {
  data: ScorecardData;
  onWhy?: () => void;
}) {
  const total = data.aptitude.score + data.machine.score + data.interview.score;
  const maxTotal = data.aptitude.max + data.machine.max + data.interview.max;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-8 studio-desk">
        <div className="bg-[#F5F6FA] border-b border-[#DDE1EC] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono-proof text-[14px] font-bold uppercase tracking-wider text-[#5C6860]">
            Mock Drive Marksheet — {data.role}
          </span>
          {onWhy && (
            <button type="button" onClick={onWhy} className="btn-text">
              Why these marks
            </button>
          )}
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
              <p className="text-[14px] font-semibold text-[#5C6860]">Aptitude</p>
              <p className="mt-1 font-mono-proof text-[30px] font-extrabold text-[#15201A]">
                {data.aptitude.score} / {data.aptitude.max}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
              <p className="text-[14px] font-semibold text-[#5C6860]">Machine test</p>
              <p className="mt-1 font-mono-proof text-[30px] font-extrabold text-[#15201A]">
                {data.machine.score} / {data.machine.max}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F6F4EE] border border-[#E5E0D5] p-4">
              <p className="text-[14px] font-semibold text-[#5C6860]">Interview</p>
              <p className="mt-1 font-mono-proof text-[30px] font-extrabold text-[#15201A]">
                {data.interview.score} / {data.interview.max}
              </p>
            </div>
          </div>

          <div>
            <h3 className="section-heading mb-3">Where your marks went</h3>
            <div className="flex flex-wrap gap-3">
              {data.lostByTopic.map((item) => (
                <div
                  key={item.topic}
                  className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[15px]"
                >
                  <span className="font-semibold text-[#15201A]">{item.topic}</span>
                  <span className="ml-2 font-mono-proof text-[14px] font-bold text-rose-700">
                    -{item.lost} of {item.outOf}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-[#EAF2EE] border border-[#C5DDD2] px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-proof text-[15px] font-bold text-[#1E4D3B]">
              Total {total} of {maxTotal}
            </span>
            {typeof data.previousTotal === "number" && (
              <span className="font-mono-proof text-[14px] text-[#A1A1AA]">
                Previous mock: {data.previousTotal} of {maxTotal}
              </span>
            )}
          </div>
        </div>
      </section>

      <aside className="lg:col-span-4 studio-card p-5 space-y-2">
        <p className="section-heading">Examiner note</p>
        <p className="text-[16px] text-[#15201A] leading-relaxed">{data.remark}</p>
      </aside>
    </div>
  );
}
