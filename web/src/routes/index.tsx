import { useSuspenseQuery } from "@connectrpc/connect-query";
import { createFileRoute } from "@tanstack/react-router";

import { AppService } from "@/gen/holos/app/v1/app_pb";
import { SetupState } from "@/gen/holos/setup/v1/setup_pb";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const { data } = useSuspenseQuery(AppService.method.getAppState);
  return (
    <main className="p-4">
      <h1 className="text-lg font-semibold">Holos</h1>
      <p>Setup: {SetupState[data.setupState]}</p>
      <p>Accent colour: {data.instanceSettings?.accentColor}</p>
    </main>
  );
}
