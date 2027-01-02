import { createFileRoute } from "@tanstack/react-router";

import { UnavailablePage } from "@/components/unavailable-page";
import { modules } from "@/lib/modules";

export const Route = createFileRoute("/_app/settings")({
  component: () => (
    <UnavailablePage
      module={modules.settings}
      hint="You can already change the theme in the account menu."
    />
  ),
});
