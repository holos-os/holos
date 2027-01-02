import { createFileRoute, Outlet } from "@tanstack/react-router";

import { Section } from "@/components/page";

export const Route = createFileRoute("/_app/people")({
  component: () => (
    <Section
      title="People"
      tabs={[
        { to: "/people", label: "All people" },
        { to: "/people/tags", label: "Tags" },
      ]}
    >
      <Outlet />
    </Section>
  ),
});
