import { createFileRoute, notFound } from "@tanstack/react-router";

import { UnavailablePage } from "@/components/unavailable-page";
import { Permission } from "@/gen/holos/authz/v1/authz_pb";
import { can } from "@/lib/app-state";
import { modules } from "@/lib/modules";

export const Route = createFileRoute("/_app/admin")({
  beforeLoad: ({ context }) => {
    if (!can(context.appState, Permission.INSTANCE_SETTINGS_WRITE)) throw notFound();
  },
  component: () => <UnavailablePage module={modules.admin} />,
});
