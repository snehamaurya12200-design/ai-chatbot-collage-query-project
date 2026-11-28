import React from 'react';

export const ArobixStatusBar: React.FC = () => {
  return (
    <div className="flex items-center justify-between px-6 pt-4 pb-2 select-none">
      <span className="text-[13px] font-semibold tracking-tight text-[#111111] tabular-nums">
        9:41
      </span>

      <div className="flex items-center gap-1.5" aria-hidden="true">
        {/* Signal Bars */}
        <svg width="15" height="10" viewBox="0 0 15 10" fill="none">
          <rect x="0.5" y="6.5" width="2.2" height="3.5" rx="0.7" fill="#111111" />
          <rect x="4" y="4.5" width="2.2" height="5.5" rx="0.7" fill="#111111" />
          <rect x="7.5" y="2.5" width="2.2" height="7.5" rx="0.7" fill="#111111" />
          <rect x="11" y="0.5" width="2.2" height="9.5" rx="0.7" fill="#111111" />
        </svg>

        {/* Wi-Fi */}
        <svg width="13" height="10" viewBox="0 0 14 10" fill="none">
          <path
            d="M7 8.2C7.44183 8.2 7.8 8.55817 7.8 9C7.8 9.44183 7.44183 9.8 7 9.8C6.55817 9.8 6.2 9.44183 6.2 9C6.2 8.55817 6.55817 8.2 7 8.2Z"
            fill="#111111"
          />
          <path
            d="M4.3 6.5C5.02 5.8 5.96 5.4 7 5.4C8.04 5.4 8.98 5.8 9.7 6.5"
            stroke="#111111"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M2.2 4.3C3.48 3.05 5.16 2.35 7 2.35C8.84 2.35 10.52 3.05 11.8 4.3"
            stroke="#111111"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M0.5 2.1C2.28 0.45 4.53 -0.45 7 -0.45C9.47 -0.45 11.72 0.45 13.5 2.1"
            stroke="#111111"
            strokeWidth="1.35"
            strokeLinecap="round"
            transform="translate(0, 1.3)"
          />
        </svg>

        {/* Battery */}
        <svg width="21" height="10.5" viewBox="0 0 22 11" fill="none">
          <rect
            x="0.75"
            y="0.75"
            width="17.5"
            height="9.5"
            rx="2.6"
            stroke="#111111"
            strokeOpacity="0.4"
            strokeWidth="1.1"
          />
          <rect x="2.2" y="2.2" width="14.6" height="6.6" rx="1.5" fill="#111111" />
          <path
            d="M19.5 3.6C20.2 3.85 20.6 4.55 20.6 5.5C20.6 6.45 20.2 7.15 19.5 7.4V3.6Z"
            fill="#111111"
            fillOpacity="0.45"
          />
        </svg>
      </div>
    </div>
  );
};
