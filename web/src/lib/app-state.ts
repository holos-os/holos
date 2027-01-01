import type { Transport } from "@connectrpc/connect";
import { createQueryOptions } from "@connectrpc/connect-query";

import { AppService } from "@/gen/holos/app/v1/app_pb";

/** Who is signed in and how the instance is set up. Loaded before first render. */
export function appStateQuery(transport: Transport) {
  return createQueryOptions(AppService.method.getAppState, {}, { transport });
}
