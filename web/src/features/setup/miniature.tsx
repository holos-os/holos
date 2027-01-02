import type { SVGProps } from "react";

import { Logo } from "@/components/logo";
import { visibleColor } from "@/lib/accent";

/** A drawing of the dashboard, in the theme of the element around it. */
export function Miniature() {
  return (
    <>
      <svg viewBox="0 0 166 176" aria-hidden className="w-full bg-background sm:hidden">
        <Heading x={14} y={19.5} scale={1.27} />
        <Agenda x={14} right={152} rows={[49, 72, 103, 126]} rule={12} now={88} scale={1.2} />
        <rect y={142} width={166} height={34} className="fill-canvas" />
        <rect y={142} width={166} height={0.75} className="fill-border" />
        {[20.75, 62.25, 103.75, 145.25].map((x, index) => (
          <g key={x} {...navigationStyles(index === 0)}>
            <rect x={x - 4} y={149.5} width={8} height={8} rx={2.25} />
            <Bar x={x - 8} y={164.5} width={16} />
          </g>
        ))}
      </svg>

      <svg viewBox="0 0 186 128" aria-hidden className="w-full bg-background max-sm:hidden">
        <rect width={48} height={128} className="fill-canvas" />
        <rect x={48} width={0.75} height={128} className="fill-border" />
        <svg x={8} y={9} width={9} height={9} className="text-primary-text">
          <Logo />
        </svg>
        <Bar x={20.5} y={13.5} width={15} height={4} className="fill-foreground" />
        <rect x={5} y={25} width={38} height={11} rx={2.5} className="fill-primary-soft" />
        {[21, 15, 18].map((width, index) => (
          <g key={width} {...navigationStyles(index === 0)}>
            <Bar x={9} y={30.5 + index * 12.25} width={4} />
            <Bar x={16} y={30.5 + index * 12.25} width={width} />
          </g>
        ))}
        <Heading x={61} y={15.75} scale={1} />
        <Agenda
          x={61}
          right={186}
          rows={[40, 57.5, 84.5, 102.5, 120.5]}
          rule={9}
          now={71.25}
          scale={1}
        />
      </svg>
    </>
  );
}

function navigationStyles(isCurrent: boolean): SVGProps<SVGGElement> {
  return isCurrent
    ? { className: "fill-primary-text" }
    : { className: "fill-muted-foreground", opacity: 0.6 };
}

interface BarProps extends SVGProps<SVGRectElement> {
  x: number;
  /** The middle, as everything in a row shares it. */
  y: number;
  width: number;
  height?: number;
}

/** A word, or a few. */
function Bar({ y, height = 3, ...props }: BarProps) {
  return <rect y={y - height / 2} height={height} rx={height / 2} {...props} />;
}

function Heading({ x, y, scale }: { x: number; y: number; scale: number }) {
  const height = 5.5 * scale;
  return (
    <>
      <Bar x={x} y={y} width={27 * scale} height={height} className="fill-foreground" />
      <Bar
        x={x + 30 * scale}
        y={y}
        width={22 * scale}
        height={height}
        className="fill-muted-foreground"
        opacity={0.5}
      />
    </>
  );
}

// The first two are over.
const events = [
  { color: visibleColor("#16a34a"), time: 15, title: 38 },
  { color: visibleColor("#ca8a04"), time: 19, title: 28 },
  { color: visibleColor("#ea580c"), time: 19, title: 44 },
  { color: visibleColor("#2563eb"), time: 19, title: 62 },
  { color: visibleColor("#db2777"), time: 15, title: 34 },
];

interface AgendaProps {
  x: number;
  right: number;
  /** Where each event is. */
  rows: number[];
  /** How far above an event its hairline is. */
  rule: number;
  /** Where the line for the current time is, which takes the place of a hairline. */
  now: number;
  /** Stretches the titles. */
  scale: number;
}

function Agenda({ x, right, rows, rule, now, scale }: AgendaProps) {
  return (
    <>
      {rows.map((y, index) => {
        const { color, time, title } = events[index]!;
        const isOver = y < now;
        const isNext = !isOver && rows[index - 1]! < now;
        return (
          <g key={y}>
            {!isNext && (
              <rect x={x} y={y - rule} width={right - x} height={0.75} className="fill-border" />
            )}
            <Bar
              x={x}
              y={y}
              width={time}
              className="fill-muted-foreground"
              opacity={isOver ? 0.45 : 0.7}
            />
            <circle cx={x + 27} cy={y} r={2} style={{ fill: color }} opacity={isOver ? 0.5 : 1} />
            <Bar
              x={x + 33}
              y={y}
              width={title * scale}
              height={3.5}
              className={isOver ? "fill-muted-foreground" : "fill-foreground"}
              opacity={isOver ? 0.55 : 0.85}
            />
          </g>
        );
      })}
      <Bar x={x} y={now} width={13 * scale} height={3.5} className="fill-primary-text" />
      <rect
        x={x + 25}
        y={now - 0.625}
        width={right - x - 25}
        height={1.25}
        className="fill-primary"
      />
    </>
  );
}
