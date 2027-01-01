import { createFileRoute } from "@tanstack/react-router";

import { NotFound } from "@/components/problem-page";

// Any other address, so that a mistyped one keeps the navigation.
export const Route = createFileRoute("/_app/$")({ component: NotFound });
