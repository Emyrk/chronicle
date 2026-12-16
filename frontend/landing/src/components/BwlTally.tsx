/** One small mark per unit, ten to a row, so two counts compare by eye. */
function Units({ count, color, square }: { count: number; color: string; square?: boolean }) {
  return (
    <span className="grid w-fit grid-cols-10 gap-[2px]">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`size-1.5 ${square ? "rounded-[1px]" : "rounded-full"}`} style={{ background: color }} />
      ))}
    </span>
  );
}

export function Tally({ groups, square, unit }: { groups: { name: string; color: string; count: number }[]; square?: boolean; unit: string }) {
  return (
    <div>
      <p className="tabular-nums">
        <span className="font-wow text-2xl">{groups.reduce((sum, g) => sum + g.count, 0)}</span>
        <span className="text-xs text-muted-foreground"> {unit}</span>
      </p>
      <div className="mt-1.5 flex gap-2 sm:gap-3">
        {groups.map(({ name, color, count }) => (
          <div key={name}>
            <Units count={count} color={color} square={square} />
            {name && <p className="mt-1 text-xs tabular-nums text-muted-foreground">{name} · {count}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
