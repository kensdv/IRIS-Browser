import React from "react";
import { EmptyState } from "../components/ui";
import { Shield } from "lucide-react";

export function Proxies() {
  return (
    <EmptyState
      title="No proxies configured"
      description="Add HTTP/SOCKS proxies to route profiles through."
      action={<button className="px-4 py-2 text-sm font-medium bg-iris-accent text-iris-text rounded-md hover:bg-iris-accent-hi transition-colors">
        Add Proxy
      </button>}
    />
  );
}
