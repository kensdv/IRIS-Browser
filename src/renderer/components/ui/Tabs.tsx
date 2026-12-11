import React, { useState } from "react";
import { cn } from "../../lib/utils";

interface Tab {
  id: string;
  label: string;
  content: React.ReactNode;
}

interface TabsProps {
  tabs: Tab[];
  defaultTab?: string;
  className?: string;
}

export function Tabs({ tabs, defaultTab, className }: TabsProps) {
  const [activeTab, setActiveTab] = useState(defaultTab || tabs[0]?.id);

  return (
    <div className={cn("w-full", className)}>
      <div className="flex border-b border-iris-border">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded-t-md",
              activeTab === tab.id
                ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
                : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="p-4 bg-iris-bg-raised">
        {tabs.find((tab) => tab.id === activeTab)?.content}
      </div>
    </div>
  );
}
