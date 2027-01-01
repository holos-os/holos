import { Cake, CalendarDays, MapPin } from "lucide-react";
import { Fragment } from "react";

import { EmptyState } from "@/components/states";
import { isOver, nowIndex, toAgenda, type AgendaEntry } from "@/features/dashboard/schedule";
import { type Event, EventKind } from "@/gen/holos/dashboard/v1/dashboard_pb";
import { visibleColor } from "@/lib/accent";
import { usePreferences } from "@/lib/app-state";
import { formatTime, type IsoDate } from "@/lib/datetime";
import { cn } from "@/lib/utils";

interface AgendaProps {
  events: Event[];
  today: IsoDate;
  now: Date;
}

/** A day's events, with a line at the current time. */
export function Agenda({ events, today, now }: AgendaProps) {
  const preferences = usePreferences();
  if (events.length === 0) {
    return (
      <div className="border-t">
        <EmptyState
          icon={CalendarDays}
          title="Nothing on your calendar today"
          description="Today's events and birthdays will be listed here."
        />
      </div>
    );
  }

  const entries = toAgenda(events, today, preferences);
  const hasTimes = entries.some(({ start }) => start);
  const line = <NowLine key="now" time={formatTime(now, preferences)} />;
  const nowAt = nowIndex(entries, now);
  return (
    <ol className="border-b">
      {entries.map((entry, index) => (
        <Fragment key={entry.event.id}>
          {hasTimes && index === nowAt && line}
          <Row entry={entry} over={isOver(entry, now)} />
        </Fragment>
      ))}
      {hasTimes && nowAt === entries.length && line}
    </ol>
  );
}

/** Time, marker and text. */
const rowGrid =
  "grid grid-cols-[6rem_1rem_minmax(0,1fr)] gap-x-2 sm:grid-cols-[10.5rem_1rem_minmax(0,1fr)]";

function Row({ entry, over }: { entry: AgendaEntry; over: boolean }) {
  const { event, from, until, day } = entry;
  return (
    <li className={cn(rowGrid, // The line for the current time takes the place of a border.
        "border-t py-2.5 [[data-now]+&]:border-t-0",
        over && "text-muted-foreground")}>
      <span className="text-muted-foreground tabular-nums *:block sm:*:inline">
        <span>{from}</span>
        {until && (
          <>
            <span className="max-sm:sr-only"> – </span>
            <span>{until}</span>
          </>
        )}
      </span>
      <Marker event={event} over={over} />
      <div className="min-w-0 sm:flex sm:justify-between sm:gap-6">
        <p className={cn("min-w-0 break-words", !over && "font-medium")}>
          {event.title}
          {over && <span className="sr-only"> (over)</span>}
        </p>
        {(day || event.location) && (
          <p className="flex min-w-0 items-start gap-3 text-muted-foreground sm:max-w-1/2 sm:shrink-0">
            {day && <span className="shrink-0">{day}</span>}
            {event.location && (
              <span className="flex min-w-0 items-start gap-1">
                <MapPin aria-hidden className="mt-[3px] size-3.5 shrink-0" />
                <span className="sr-only">Location: </span>
                <span className="min-w-0 break-words">{event.location}</span>
              </span>
            )}
          </p>
        )}
      </div>
    </li>
  );
}

function Marker({ event, over }: { event: Event; over: boolean }) {
  // Without a colour of its own, an event has the accent's.
  const color = event.color ? visibleColor(event.color) : "var(--primary)";
  return (
    <span className={cn("flex h-5 items-center justify-center", over && "opacity-50")}>
      {event.kind === EventKind.BIRTHDAY ? (
        <>
          <Cake aria-hidden className="size-4" style={{ color }} />
          <span className="sr-only">Birthday: </span>
        </>
      ) : (
        <span className="size-2 rounded-full" style={{ backgroundColor: color }} />
      )}
    </span>
  );
}

function NowLine({ time }: { time: string }) {
  return (
    <li data-now className={cn(rowGrid, "items-center text-primary-text")}>
      <span className="py-1 text-xs font-semibold tabular-nums">
        <span className="sr-only">Now: </span>
        {time}
      </span>
      <span aria-hidden className="col-span-2 h-px bg-primary" />
    </li>
  );
}

/** The outline of an agenda that is still loading. */
export function AgendaSkeleton() {
  return (
    <div className="animate-appear border-t">
      <span className="sr-only">Loading today's events…</span>
      {["w-40", "w-56", "w-32"].map((width) => (
        <div key={width} aria-hidden className={cn(rowGrid, "items-center border-b py-2.5")}>
          <span className="my-1 h-3 w-16 rounded-sm bg-accent" />
          <span className="size-2 justify-self-center rounded-full bg-accent" />
          <span className={cn("h-3 max-w-full rounded-sm bg-accent", width)} />
        </div>
      ))}
    </div>
  );
}
