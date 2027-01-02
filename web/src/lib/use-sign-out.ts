import { useMutation } from "@connectrpc/connect-query";

import { toast } from "@/components/ui/toast";
import { AuthService } from "@/gen/holos/auth/v1/auth_pb";
import { forgetTheme } from "@/lib/appearance";
import { errorMessage } from "@/lib/errors";
import { leaveTo } from "@/lib/redirects";

export function useSignOut(): () => void {
  const { mutate } = useMutation(AuthService.method.logout, {
    // Loading the page again leaves none of the user's data in memory.
    onSuccess: () => {
      forgetTheme();
      leaveTo("/login");
    },
    onError: (error) => {
      toast.add({
        title: "You are still signed in",
        description: errorMessage(error),
        priority: "high",
      });
    },
  });
  return () => mutate({});
}
