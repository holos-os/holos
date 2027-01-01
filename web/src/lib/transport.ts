import { createConnectTransport } from "@connectrpc/connect-web";

// Same origin in every environment: Vite proxies /api to the server during
// development.
export const transport = createConnectTransport({ baseUrl: "/api" });
