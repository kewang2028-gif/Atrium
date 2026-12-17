import { Compass } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="surface w-full max-w-md">
        <EmptyState
          icon={Compass}
          title="Page not found"
          description="The page you are looking for does not exist or has moved."
          action={
            <Button asChild>
              <Link href="/">Back to Portfolio Overview</Link>
            </Button>
          }
        />
      </div>
    </div>
  );
}
