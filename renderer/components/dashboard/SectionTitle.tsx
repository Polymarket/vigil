import { CentralIcon } from "@central-icons-react/all";

export function SectionTitle({
  children,
  href,
}: {
  children: string;
  href?: string;
}) {
  if (!href) {
    return <h2 className="text-heading text-text-title">{children}</h2>;
  }

  return (
    <h2
      className="text-heading text-text-title flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors"
      onClick={() => window.electronAPI?.openExternal(href)}
    >
      {children}
      <CentralIcon
        name="IconArrowUpRight"
        size={14}
        className="text-text-muted"
        join="round"
        fill="outlined"
        radius="1"
        stroke="1.5"
      />
    </h2>
  );
}
