export function LogosBetaTag({ className = "" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded border border-[#B7FF77]/25 bg-[#B7FF77]/10 px-1 py-px text-[9px] font-medium uppercase tracking-[0.12em] text-[#B7FF77] ${className}`}
    >
      Beta
    </span>
  );
}

export default function LogosMark({ className = "h-4 w-4", ...props }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
      {...props}
    >
      <circle cx="8" cy="8" r="6.5" stroke="#B7FF77" strokeWidth="1.25" />
      <circle cx="8" cy="8" r="2.5" fill="#B7FF77" />
      <path
        d="M8 1.5V3M8 13V14.5M1.5 8H3M13 8H14.5M3.05 3.05L4.1 4.1M11.9 11.9L12.95 12.95M3.05 12.95L4.1 11.9M11.9 4.1L12.95 3.05"
        stroke="#B7FF77"
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}
