import "./styles.css";

import { TransportProvider } from "@connectrpc/connect-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createQueryClient } from "@/lib/query-client";
import { transport } from "@/lib/transport";
import { createAppRouter } from "@/router";

// The back/forward cache brings a page back as it was left: with the private
// data of somebody who has signed out, or waiting for a sign-in that was
// cancelled. So load it again, and hide it on leaving so that it is not seen first.
window.addEventListener("pagehide", ({ persisted }) => {
  document.body.hidden = persisted;
});
window.addEventListener("pageshow", ({ persisted }) => {
  if (persisted) window.location.reload();
});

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
