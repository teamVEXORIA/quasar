"use client";

export interface TerrainTile {
  skillId: string;
  skillName: string;
  verifiedCount: number;
  totalStudents: number;
}

export function TerrainMosaic({
  tiles,
  selectedSkillId,
  onSelectSkill,
}: {
  tiles: TerrainTile[];
  selectedSkillId?: string | null;
  onSelectSkill?: (tile: TerrainTile) => void;
}) {
  const width = 680;
  let curX = 0;
  let curY = 0;
  let rowHeight = 0;

  const placed = tiles.map((tile) => {
    const ratio = tile.totalStudents > 0 ? tile.verifiedCount / tile.totalStudents : 0;
    const tileW = Math.max(115, Math.round(105 + (tile.totalStudents / 120) * 75));
    const tileH = Math.max(68, Math.round(64 + ratio * 34));

    if (curX + tileW > width) {
      curX = 0;
      curY += rowHeight + 8;
      rowHeight = 0;
    }

    const box = { ...tile, x: curX, y: curY, w: tileW, h: tileH, ratio };
    curX += tileW + 8;
    rowHeight = Math.max(rowHeight, tileH);
    return box;
  });

  const totalHeight = Math.max(140, curY + rowHeight + 8);

  const fillForRatio = (r: number) => {
    if (r >= 0.65) return { bg: "#1E4D3B", fg: "#FFFFFF", stroke: "#153A2C" };
    if (r >= 0.35) return { bg: "#D1FAE5", fg: "#065F46", stroke: "#A7F3D0" };
    return { bg: "#F0EDE4", fg: "#15201A", stroke: "#E5E0D5" };
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${totalHeight}`}
      className="w-full h-auto"
      role="img"
      aria-label="Verified skill coverage mosaic"
    >
      {placed.map((t) => {
        const colors = fillForRatio(t.ratio);
        const pct = t.totalStudents > 0 ? Math.round(t.ratio * 100) : 0;
        return (
          <g
            key={t.skillId}
            onClick={() => onSelectSkill?.(t)}
            className={onSelectSkill ? "cursor-pointer" : ""}
          >
            <rect
              x={t.x}
              y={t.y}
              width={t.w}
              height={t.h}
              rx={10}
              fill={colors.bg}
              stroke={selectedSkillId === t.skillId ? "#C27824" : colors.stroke}
              strokeWidth={selectedSkillId === t.skillId ? "3" : "1.5"}
            />
            <text x={t.x + 12} y={t.y + 26} fill={colors.fg} fontSize="14" fontWeight="700">
              {t.skillName}
            </text>
            <text x={t.x + 12} y={t.y + 48} fill={colors.fg} fontSize="14" fontFamily="monospace">
              {t.verifiedCount}/{t.totalStudents} ({pct}%)
            </text>
          </g>
        );
      })}
    </svg>
  );
}
