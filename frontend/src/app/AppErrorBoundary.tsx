import React from 'react';
import { Button } from '@/components/ui/Button';
import { LiquidBackdrop } from '@/components/ui/LiquidBackdrop';

interface State {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <>
          <LiquidBackdrop />
          <div className="relative z-10 flex min-h-dvh items-center justify-center p-6">
            <div className="glass-lens glass-lens-refract liquid-enter-modal max-w-md rounded-[var(--radius-xl)] p-6 text-center">
              <h1 className="text-base font-semibold text-[var(--ink-primary)]">Workspace hit an error</h1>
              <p className="mt-2 text-xs text-[var(--ink-secondary)]">{this.state.message}</p>
              <Button
                variant="primary"
                size="sm"
                className="mt-4"
                onClick={() => window.location.reload()}
              >
                Reload workspace
              </Button>
            </div>
          </div>
        </>
      );
    }
    return this.props.children;
  }
}
