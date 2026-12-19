import { Component, type ErrorInfo, type ReactNode } from 'react';

interface StudioErrorBoundaryProps {
  children: ReactNode;
}

interface StudioErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class StudioErrorBoundary extends Component<
  StudioErrorBoundaryProps,
  StudioErrorBoundaryState
> {
  state: StudioErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: unknown): StudioErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Terjadi kesalahan pada aplikasi studio.',
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('StudioErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full flex items-center justify-center bg-[#0B0B0D] p-6 text-[#F4F3EF]">
          <div className="max-w-md w-full rounded-xl bg-[#131318] border border-[#26262E] shadow-xl p-6 space-y-3">
            <h1 className="font-display text-lg font-semibold text-[#F8F7F4]">Kiboverse</h1>
            <p className="text-xs text-[#F87171] leading-relaxed">
              Terjadi kendala saat memuat tampilan studio: {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 py-2 rounded-lg text-xs font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] transition-colors cursor-pointer"
            >
              Muat Ulang Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
