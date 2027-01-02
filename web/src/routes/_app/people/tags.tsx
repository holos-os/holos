import { createFileRoute } from "@tanstack/react-router";
import { Tag } from "lucide-react";

import { UnavailablePage } from "@/components/unavailable-page";

export const Route = createFileRoute("/_app/people/tags")({
  component: () => <UnavailablePage module={{ label: "Tags", icon: Tag }} />,
});
