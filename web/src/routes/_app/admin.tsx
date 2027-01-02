import { createFileRoute, notFound } from "@tanstack/react-router";

import { UnavailablePage } from "@/components/unavailable-page";
import { isAdmin } from "@/lib/app-state";
import { modules } from "@/lib/modules";

export const Route = createFileRoute("/_app/admin")({
  beforeLoad: ({ context }) => {
    if (!isAdmin(context.appState)) throw notFound();
  },
  component: () => <UnavailablePage module={modules.admin} />,
});
