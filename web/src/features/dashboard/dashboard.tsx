import { useQuery } from "@connectrpc/connect-query";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useEffect } from "react";

import { Page } from "@/components/page";
import { LoadError } from "@/components/states";
import { Agenda, AgendaSkeleton } from "@/features/dashboard/agenda";
import { Permission } from "@/gen/holos/authz/v1/authz_pb";
import { DashboardService } from "@/gen/holos/dashboard/v1/dashboard_pb";
import { can, useAppState, usePreferences } from "@/lib/app-state";
import { dateAt, formatDate, weekday } from "@/lib/datetime";
import { modules } from "@/lib/modules";
import { useNow } from "@/lib/use-now";

export function Dashboard() {
  const preferences = usePreferences();
  const { data, error, isFetching, refetch } = useQuery(
    DashboardService.method.getDashboard,
    {},
    { refetchOnMount: "always" },
  );

  const now = useNow();
  const { timeZone } = preferences;
  const loadedDate = data?.today;
  useEffect(() => {
    // Midnight has passed since the events were loaded. The server's clock may be
    // behind, so this asks again every minute, when now changes, until they agree.
    if (loadedDate && loadedDate !== dateAt(now, timeZone)) void refetch();
  }, [loadedDate, now, timeZone, refetch]);

  const today = loadedDate ?? dateAt(now, timeZone);

  return (
    <Page
      title="Dashboard"
      heading={
        <>
          {weekday(today)}{" "}
          <span className="font-normal text-muted-foreground">
            {formatDate(today, preferences)}
          </span>
        </>
      }
    >
      <div className="grid gap-x-12 gap-y-8 xl:grid-cols-[minmax(0,1fr)_15rem]">
        <section aria-labelledby="agenda-heading">
          <h2 id="agenda-heading" className="pb-2 font-medium">
            Today
          </h2>
          {data ? (
            <Agenda events={data.events} today={data.today} now={now} />
          ) : error ? (
            <LoadError
              title="Today's events did not load."
              error={error}
              retrying={isFetching}
              onRetry={() => void refetch()}
            />
          ) : (
            <AgendaSkeleton />
          )}
        </section>
        <ModuleLinks />
      </div>
    </Page>
  );
}

function ModuleLinks() {
  const isAdmin = can(useAppState(), Permission.INSTANCE_SETTINGS_WRITE);
  const { people, calendar, settings, admin } = modules;
  const links = [people, calendar, settings, ...(isAdmin ? [admin] : [])];
  return (
    <section aria-labelledby="modules-heading">
      <h2 id="modules-heading" className="pb-2 font-medium">
        Modules
      </h2>
      <ul className="border-t">
        {links.map(({ to, label, icon: Icon, available }) => (
          <li key={to} className="border-b">
            <Link
              to={to}
              className="group flex min-h-control items-center gap-2.5 py-1.5 hover:text-primary-text focus-visible:-outline-offset-2"
            >
              <Icon
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground group-hover:text-primary-text"
              />
              <span className="flex-1">{label}</span>
              {available ? (
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <span className="text-xs text-muted-foreground">Not available yet</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
