import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ocorreu um erro inesperado.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Lux Code ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center bg-[#050608] px-6 text-center text-[#F8FAFC]">
          <div className="max-w-md rounded-2xl border border-white/15 bg-[#0D0F14] p-6 shadow-2xl">
            <h1 className="text-lg font-semibold text-white">
              Algo interrompeu a sessão
            </h1>
            <p className="mt-2 text-sm text-[#94A3B8]">
              Não foi possível concluir a operação agora. Recarregue a página para continuar.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-b from-white to-[#CBD5E1] px-5 py-2.5 text-sm font-semibold text-[#050608] transition-opacity hover:opacity-90"
            >
              Recarregar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
