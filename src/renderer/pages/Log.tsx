import React from "react";
import { EmptyState } from "../components/ui";
import { ScrollText } from "lucide-react";

export function Log() {
  return (
    <EmptyState
      title="No action history"
      description="Browser actions and profile changes will be logged here."
    />
  );
}
