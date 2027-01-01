import "./styles.css";

import { TransportProvider } from "@connectrpc/connect-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { applyRememberedTheme } from "@/lib/appearance";
import { createQueryClient } from "@/lib/query-client";
import { transport } from "@/lib/transport";
import { createAppRouter } from "@/router";

applyRememberedTheme();

const queryClient = createQueryClient();
const router = createAppRouter({ queryClient, transport });

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");

createRoot(root).render(
  <StrictMode>
    <TransportProvider transport={transport}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </TransportProvider>
  </StrictMode>,
);
