import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full arobix-canvas-bg flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-[28px] bg-white p-6 arobix-panel-shadow text-center space-y-4">
            <h1 className="text-[20px] font-bold text-[#141414]">Something went wrong</h1>
            <p className="text-[13px] text-[#555558] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 rounded-full bg-[#0B0B0D] text-white text-[13px] font-medium hover:bg-[#1E1E22] cursor-pointer"
            >
              Reload Assistant
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
