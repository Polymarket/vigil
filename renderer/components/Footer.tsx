import { CentralIcon } from "@central-icons-react/all";

function VigilLogo() {
  return (
    <svg
      width="44"
      height="59"
      viewBox="0 0 44 59"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="translate-y-[9px]"
    >
      <path
        d="M41.7565 51.9863C41.6447 51.8676 41.4481 51.9456 41.4244 52.115C41.0719 54.7518 38.3369 61.9536 31.7349 61.9536H11.478C9.41745 61.9536 8.66846 63.8177 8.66846 64.9564C8.66846 66.8001 9.96988 68.0134 11.4035 67.9998H30.4436C37.9065 67.9998 43.9764 63.9702 43.9764 58.3476C43.9764 55.8193 43.1664 53.6435 41.7565 51.9863Z"
        fill="currentColor"
      />
      <path
        d="M35.4868 36.6335C35.3783 36.5047 35.175 36.5725 35.1377 36.742L29.5321 59.5507H30.8098C33.6499 59.5507 35.3478 58.6356 36.9678 55.6837C40.5569 48.9157 39.591 41.8832 35.4868 36.6335Z"
        fill="currentColor"
      />
      <path
        d="M4.11358 36.8029C0.99558 40.6903 -0.332956 45.1063 0.0703498 49.4715C0.585497 55.1482 4.08985 59.2253 7.29258 61.5265C7.39425 61.6045 7.54676 61.5604 7.61455 61.4418C8.25848 60.2658 9.15999 59.9201 9.83781 59.7405C9.95982 59.7066 10.0378 59.571 10.0039 59.4422L4.19831 36.9114C4.16102 36.7521 3.89328 36.6504 4.11358 36.8029Z"
        fill="currentColor"
      />
      <path
        d="M30.674 0.329305L25.1294 4.29118C23.0349 3.61336 21.5504 3.39984 19.7203 3.39984C17.8902 3.39984 16.4057 3.61336 14.5112 4.29118L8.96662 0.329305C7.74314 -0.446802 6.67896 0.210687 6.67896 1.65445V13.6316C6.67896 19.5693 12.4981 24.3717 19.5983 24.3717H19.8457C26.9425 24.3717 32.7617 19.2812 32.7617 13.6316V1.65445C32.7617 0.210687 31.7009 -0.446802 30.674 0.329305Z"
        fill="currentColor"
      />
      <path
        d="M30.6402 23.1822C27.4477 25.8426 23.8349 26.9712 19.8018 26.9712H19.5985C15.3993 26.9712 11.773 25.6088 8.75325 23.1754C6.42831 27.2627 5.82843 32.0413 6.5876 35.3661L12.505 59.5135H18.5038V46.0147C18.5038 45.0318 19.2629 44.72 19.7577 44.72C20.4118 44.72 20.9439 45.2623 20.9439 45.957V59.5135H26.919L32.955 35.3661C33.8768 31.6313 33.1889 27.1949 30.6402 23.1822Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Footer({
  onSettingsClick,
  isSyncing,
}: {
  onSettingsClick: () => void;
  isSyncing: boolean;
}) {
  return (
    <footer className="mx-auto flex w-full max-w-[1200px] items-baseline gap-4 px-12 py-0">
        {/* Logo + wordmark — same color as settings, 60% opacity */}
        <div className="flex items-baseline gap-1 text-text-muted opacity-60">
          <VigilLogo />
          <span
            className="font-heading text-[68px] font-semibold leading-[68px] tracking-[-0.935px]"
            style={{ fontVariationSettings: "'opsz' 14, 'wdth' 100" }}
          >
            Vigil
          </span>
        </div>

        {/* Settings + sync spinner */}
        <div className="flex items-center gap-2">
          <button
            onClick={onSettingsClick}
            className="flex items-center gap-1 text-text-muted transition-colors hover:text-text-title"
          >
            <CentralIcon
              join="round"
              fill="filled"
              radius="1"
              stroke="1.5"
              name="IconSettingsGear2"
              size={24}
            />
            <span className="text-body-semibold whitespace-nowrap tracking-[-0.13px]">
              Settings
            </span>
          </button>
          {isSyncing && (
            <CentralIcon
              join="round"
              fill="outlined"
              radius="1"
              stroke="1.5"
              name="IconLoader"
              size={16}
              className="animate-spin text-text-muted"
            />
          )}
        </div>
    </footer>
  );
}
