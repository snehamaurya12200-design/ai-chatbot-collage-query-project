import React, { useState } from 'react';
import { ArobixStatusBar } from './ArobixStatusBar';

interface ArobixOnboardingPanelProps {
  kbCounts: { faqs: number; notices: number; docs: number };
  compact?: boolean;
  onGetStarted: () => void;
  onOpenKnowledgeBase: () => void;
}

const SLIDES = [
  {
    title: 'College Student\nQuery Assistant',
    subtitle:
      'Instant verified college answers plus structured 2, 5, 10 & 15-mark university exam answers.',
  },
  {
    title: 'Voice queries in\n3 campus languages',
    subtitle:
      'Speak naturally in English, Hindi, or Marathi and listen to answers with live audio controls.',
  },
  {
    title: 'Syllabus PDFs &\nExam Prep Notes',
    subtitle:
      'Upload syllabus PDFs or notes, save structured exam answers, and export revision PDFs.',
  },
];

export const ArobixOnboardingPanel: React.FC<ArobixOnboardingPanelProps> = ({
  kbCounts,
  compact = false,
  onGetStarted,
  onOpenKnowledgeBase,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  const slide = SLIDES[slideIndex];

  return (
    <section
      aria-label="College Student Query Assistant overview"
      className={`relative w-full rounded-[28px] lg:rounded-[34px] arobix-onboarding-bg arobix-panel-shadow overflow-hidden flex flex-col justify-between select-none ${
        compact ? 'min-h-[390px] sm:min-h-[420px]' : 'h-[430px] sm:h-[460px] lg:h-[440px]'
      }`}
    >
      {/* Top Status + Carousel Indicators + Hero Typography */}
      <div className="relative z-10">
        <div className="hidden lg:block">
          <ArobixStatusBar />
        </div>

        <div className="px-5 sm:px-6 pt-4 lg:pt-2.5">
          {/* Interactive Carousel Indicators */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Feature slides">
              {SLIDES.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  role="tab"
                  aria-selected={slideIndex === idx}
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-[4px] rounded-full transition-all duration-200 cursor-pointer ${
                    slideIndex === idx
                      ? 'w-5 bg-[#141414]'
                      : 'w-2.5 bg-[#C8C3B4] hover:bg-[#9C978A]'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenKnowledgeBase}
              className="text-[11px] font-medium text-[#555558] hover:text-[#141414] transition-colors cursor-pointer tabular-nums"
            >
              {kbCounts.faqs + kbCounts.notices + kbCounts.docs} Docs
            </button>
          </div>

          <h1 className="text-[22px] sm:text-[23px] leading-[1.16] tracking-[-0.025em] font-bold text-[#141414] whitespace-pre-line">
            {slide.title}
          </h1>

          <p className="text-[12px] leading-[1.48] text-[#555558] mt-2 max-w-[270px]">
            {slide.subtitle}
          </p>
        </div>
      </div>

      {/* Hero 3D Robot Image — properly resized for mobile & desktop */}
      <div className="relative flex-1 w-full min-h-[190px] -mt-1 overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/arobix_hero_robot_1795844326363.jpg"
            alt="Arobix 3D college assistant robot"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-top"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-[#F5EFE0] to-[#E6D8BA] flex items-center justify-center">
            <span className="text-[13px] font-semibold text-[#3B3529]">Arobix Assistant</span>
          </div>
        )}

        {/* Top gradient blend */}
        <div
          className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#f3eedc] via-[#f3eedc]/65 to-transparent pointer-events-none"
          aria-hidden="true"
        />

        {/* Bottom Action Bar */}
        <div className="absolute inset-x-4 bottom-3.5 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onGetStarted}
              className="flex-1 min-h-[42px] rounded-full bg-[#0B0B0D] text-white text-[12px] font-medium shadow-lg hover:bg-[#1E1E22] active:scale-[0.98] transition-all cursor-pointer px-3"
            >
              Ask AI Assistant
            </button>
            <button
              type="button"
              onClick={onOpenKnowledgeBase}
              className="min-h-[42px] px-3.5 rounded-full bg-white/95 text-[#141414] text-[11.5px] font-medium shadow-md hover:bg-white transition-colors cursor-pointer shrink-0"
            >
              Knowledge Base
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
