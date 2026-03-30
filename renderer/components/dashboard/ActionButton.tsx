import { CentralIcon, type CentralIconProps } from "@central-icons-react/all";

type IconName = CentralIconProps["name"];

interface ActionButtonProps {
  label: string;
  icon?: IconName;
  href?: string;
  withArrow?: boolean;
}

export function ActionButton({ label, icon, href, withArrow }: ActionButtonProps) {
  const handleClick = () => {
    if (href) {
      window.electronAPI?.openExternal(href);
    }
  };

  return (
    <button
      onClick={handleClick}
      className="relative flex cursor-pointer items-center justify-center gap-[5px] overflow-clip rounded-[6px] border-[0.5px] border-border-btn py-[6px] pl-[10px] pr-[6px] transition-colors hover:bg-white/[0.06]"
    >
      {/* Background fill */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[6px] bg-surface-dark"
      />
      {/* Content */}
      <span className="text-label relative whitespace-nowrap text-text-btn">{label}</span>
      {icon && (
        <CentralIcon
          join="round"
          fill="outlined"
          radius="1"
          stroke="1.5"
          name={icon}
          size={14}
          className="relative text-text-btn opacity-50"
        />
      )}
      {withArrow && !icon && (
        <CentralIcon
          join="round"
          fill="outlined"
          radius="1"
          stroke="1.5"
          name="IconArrowUpRight"
          size={14}
          className="relative text-text-btn opacity-50"
        />
      )}
      {/* Inset shadow overlay */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0px_1px_3px_0px_rgba(0,0,0,0.25)]"
      />
    </button>
  );
}
