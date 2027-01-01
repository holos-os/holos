import { createFileRoute } from "@tanstack/react-router";

import { UnavailablePage } from "@/components/unavailable-page";
import { modules } from "@/lib/modules";

export const Route = createFileRoute("/_app/calendar")({
  component: () => <UnavailablePage module={modules.calendar} />,
});
