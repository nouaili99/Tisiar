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
      message: error?.message || 'Unexpected application error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen mica-backdrop flex items-center justify-center p-6 text-[#1B1B1B] dark:text-[#F5F5F5]">
          <div className="max-w-md w-full fluent-card rounded-2xl p-6 space-y-4 text-center">
            <h1 className="text-lg font-bold">
              حدث خطأ غير متوقع / Une erreur est survenue
            </h1>
            <p className="text-xs text-[#5C5C5C] dark:text-[#A3A3A3] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-10 px-5 rounded-lg text-xs font-semibold bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#0B192C]"
            >
              إعادة التحميل / Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
