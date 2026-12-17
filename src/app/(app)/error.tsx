"use client";

import { RotateCcw } from "lucide-react";
import { ErrorState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorState
      title="This page could not be displayed"
      description="An unexpected error occurred while rendering. You can try again; if it keeps happening, note the reference below."
      detail={error.digest ? `Reference: ${error.digest}` : undefined}
      action={
        <Button variant="outline" onClick={reset}>
          <RotateCcw data-icon="inline-start" aria-hidden />
          Try again
        </Button>
      }
    />
  );
}
