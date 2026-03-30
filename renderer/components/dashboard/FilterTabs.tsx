export type KitchenTab = "open" | "drafts" | "closed";

interface FilterTabsProps {
  activeTab: KitchenTab;
  onTabChange: (tab: KitchenTab) => void;
  counts: { open: number; drafts: number; closed: number };
}

export function FilterTabs({ activeTab, onTabChange, counts }: FilterTabsProps) {
  const tabs: { key: KitchenTab; label: string; count: number }[] = [
    { key: "open", label: "Open", count: counts.open },
    { key: "drafts", label: "Drafts", count: counts.drafts },
    { key: "closed", label: "Closed", count: counts.closed },
  ];

  return (
    <div className="flex items-start gap-3">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            onClick={() => onTabChange(tab.key)}
            className={`flex h-6 cursor-pointer items-center justify-center overflow-clip rounded-[41px] transition-colors ${
              !isActive ? "hover:text-text-title" : ""
            }`}
          >
            <div className="flex items-center justify-center gap-1 whitespace-nowrap font-sans text-[14px] font-medium leading-normal tracking-[-0.33px]">
              <span
                className={
                  isActive ? "text-text-title" : "text-tab-inactive"
                }
              >
                {tab.label}
              </span>
              {(isActive || tab.count > 0) && (
                <span
                  className={`opacity-[0.98] ${
                    isActive ? "text-pr-cyan" : "text-tab-count-dim"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
