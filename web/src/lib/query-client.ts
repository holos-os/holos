import { Code, ConnectError } from "@connectrpc/connect";
import { QueryClient } from "@tanstack/react-query";

// Only failures that may go away by themselves are worth repeating.
const transient = new Set([Code.Unavailable, Code.DeadlineExceeded, Code.Unknown]);

export function shouldRetry(failures: number, error: Error): boolean {
  return failures < 2 && transient.has(ConnectError.from(error).code);
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: shouldRetry, staleTime: 30_000 } },
  });
}
