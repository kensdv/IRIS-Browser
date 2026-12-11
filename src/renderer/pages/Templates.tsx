import React from "react";
import { EmptyState } from "../components/ui";
import { LayoutTemplate } from "lucide-react";

export function Templates() {
  return (
    <EmptyState
      title="No templates saved"
      description="Save profile configurations as reusable templates."
      action={<button className="px-4 py-2 text-sm font-medium bg-iris-accent text-iris-text rounded-md hover:bg-iris-accent-hi transition-colors">
        Create Template
      </button>}
    />
  );
}
