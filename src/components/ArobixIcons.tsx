import React, { useState } from 'react';
import arobixRobotImg from '../assets/images/arobix_hero_robot_1795844326363.jpg';

const LOGO_SIZE_CLASS: Record<number, string> = {
  15: 'w-6 h-6',
  17: 'w-8 h-8',
  18: 'w-[34px] h-[34px]',
  20: 'w-9 h-9',
};

export const ArobixLogo: React.FC<{ size?: number }> = ({ size = 20 }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeClass = LOGO_SIZE_CLASS[size] || 'w-9 h-9';

  if (imgFailed) {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-full bg-[#FDF9F3] flex items-center justify-center shrink-0`}
      >
        <span className="w-3/5 h-3/5 rounded-full bg-[#EE3D1D]" />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full overflow-hidden bg-[#FDF9F3] flex items-center justify-center shrink-0`}
    >
      <img
        src="/assets/aistudio/flower_icon.jpg_005b3ba2.jpeg"
        alt="Chatbot logo"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover scale-[1.85] pointer-events-none select-none"
      />
    </span>
  );
};

export type RobotAvatarVariant = 'sm' | 'md' | 'welcome-mobile' | 'welcome-desktop';

const ROBOT_VARIANT_CLASSES: Record<RobotAvatarVariant, string> = {
  sm: 'w-6 h-6 rounded-full border border-[#E2D7BA] bg-[#FAF5E4]',
  md: 'w-8 h-8 rounded-full border border-[#E2D7BA] bg-[#FAF5E4]',
  'welcome-mobile':
    'w-14 h-14 rounded-[18px] border border-[#E3D7B8] bg-[#FAF5E4] shadow-[0_10px_22px_-10px_rgba(148,108,42,0.28)]',
  'welcome-desktop':
    'w-20 h-20 rounded-[24px] border border-[#E3D7B8] bg-[#FAF5E4] shadow-[0_14px_30px_-12px_rgba(148,108,42,0.3)]',
};

export const ArobixRobotAvatar: React.FC<{
  variant?: RobotAvatarVariant;
  alt?: string;
}> = ({ variant = 'md', alt = 'Arobix mini robot assistant' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const containerClass = ROBOT_VARIANT_CLASSES[variant];

  if (imgFailed) {
    return (
      <span className={`${containerClass} overflow-hidden flex items-center justify-center shrink-0`}>
        <ArobixLogo size={variant === 'sm' ? 15 : 18} />
      </span>
    );
  }

  return (
    <span className={`${containerClass} overflow-hidden flex items-center justify-center shrink-0`}>
      <img
        src={arobixRobotImg}
        alt={alt}
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover object-[center_20%] scale-[1.18] pointer-events-none select-none"
      />
    </span>
  );
};

export const SmartRobotIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3.5V6" stroke="#475569" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="12" cy="3" r="1.4" fill="#F59E0B" />
    <rect x="4.5" y="6.5" width="15" height="12" rx="4" fill="#7DD3FC" stroke="#0284C7" strokeWidth="1.2" />
    <rect x="7" y="9.5" width="10" height="5.5" rx="2" fill="#0F172A" />
    <circle cx="10" cy="12.2" r="1.1" fill="#38BDF8" />
    <circle cx="14" cy="12.2" r="1.1" fill="#38BDF8" />
    <path d="M9 16.5H15" stroke="#0369A1" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);

export const EmailMailboxIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M11.5 16V20.5" stroke="#78716C" strokeWidth="2.2" strokeLinecap="round" />
    <path
      d="M6 9.5C6 7.01472 8.01472 5 10.5 5H15.5C17.9853 5 20 7.01472 20 9.5V15.5H6V9.5Z"
      fill="#3B82F6"
    />
    <path
      d="M4 10C4 7.51472 6.01472 5.5 8.5 5.5C10.9853 5.5 13 7.51472 13 10V15.5H4V10Z"
      fill="#1D4ED8"
    />
    <rect x="14.5" y="7.5" width="2" height="5" rx="0.8" fill="#EF4444" />
    <rect x="14.5" y="7.5" width="4" height="2" rx="0.6" fill="#EF4444" />
  </svg>
);

export const StudyBooksIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="4.5" y="14" width="15" height="4.2" rx="1.4" fill="#3B82F6" />
    <rect x="5.5" y="9.8" width="13" height="4.2" rx="1.4" fill="#EF4444" />
    <rect x="6.5" y="5.6" width="11" height="4.2" rx="1.4" fill="#10B981" />
    <path d="M7.5 16.1H16.5" stroke="#DBEAFE" strokeWidth="1.2" strokeLinecap="round" />
    <path d="M8.5 11.9H15.5" stroke="#FEE2E2" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

export const TaskCheckIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="4" y="4" width="16" height="16" rx="4.5" fill="#16A34A" />
    <path
      d="M8.5 12.3L11 14.8L16 9.5"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const FlameTranslateIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12.5 3.5C12.5 3.5 17 7.5 17 12.5C17 15.8137 14.5376 18.5 11.5 18.5C8.46243 18.5 6 15.8137 6 12.5C6 10.1 7.4 8.2 8.7 7C8.7 8.9 9.9 10.2 11 10.5C10.5 8.1 11.3 5.5 12.5 3.5Z"
      fill="#EF4444"
    />
    <path
      d="M12 10.5C12 10.5 14.4 12.5 14.4 14.8C14.4 16.3 13.2 17.5 11.7 17.5C10.2 17.5 9 16.3 9 14.8C9 13.6 9.9 12.5 10.6 12C10.6 13.1 11.3 13.8 11.9 14C11.7 12.8 11.7 11.6 12 10.5Z"
      fill="#FBBF24"
    />
  </svg>
);

export const FolderArchiveIcon: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M4.5 7.5C4.5 6.39543 5.39543 5.5 6.5 5.5H10L11.8 7.5H17.5C18.6046 7.5 19.5 8.39543 19.5 9.5V16.5C19.5 17.6046 18.6046 18.5 17.5 18.5H6.5C5.39543 18.5 4.5 17.6046 4.5 16.5V7.5Z"
      fill="#D99B66"
    />
    <rect x="8" y="10.5" width="8" height="4.5" rx="1" fill="#FEF3C7" />
  </svg>
);
