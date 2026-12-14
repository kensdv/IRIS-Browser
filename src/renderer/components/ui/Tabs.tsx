import React, { useEffect, useRef, useState } from "react";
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
  const trackRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const activeIndex = tabs.findIndex((tab) => tab.id === activeTab);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const measure = () => {
      const buttons = track.querySelectorAll<HTMLButtonElement>("[data-tab]");
      const active = buttons[activeIndex];
      if (!active) return;
      setIndicator({ left: active.offsetLeft, width: active.offsetWidth });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeIndex, tabs.length]);

  return (
    <div className={cn("w-full", className)}>
      <div ref={trackRef} className="relative flex gap-1 border-b border-iris-border">
        {indicator && (
          <span
            aria-hidden
            className="pointer-events-none absolute bottom-0 h-[2px] rounded-full bg-[linear-gradient(90deg,var(--iris-accent),var(--iris-accent-2))] shadow-[0_0_10px_var(--iris-accent-glow)]"
            style={{
              left: indicator.left,
              width: indicator.width,
              transition:
                "left var(--iris-dur) var(--iris-ease-spring), width var(--iris-dur) var(--iris-ease-spring)"
            }}
          />
        )}
        {tabs.map((tab) => (
          <button
            key={tab.id}
            data-tab
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "iris-tactile -mb-px border-b-2 border-transparent px-3 py-2 text-[13px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent/35",
              activeTab === tab.id
                ? "text-iris-text"
                : "text-iris-text-dim hover:text-iris-text"
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div key={activeTab} className="iris-animate-in bg-iris-bg-raised p-4">
        {tabs.find((tab) => tab.id === activeTab)?.content}
      </div>
    </div>
  );
}
