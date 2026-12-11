import React from "react";
import { EmptyState } from "../components/ui";
import { Settings } from "lucide-react";

export function Settings() {
  return (
    <EmptyState
      title="Settings"
      description="Configure application preferences and default behaviors."
    />
  );
}
