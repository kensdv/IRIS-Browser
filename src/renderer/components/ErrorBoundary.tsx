import React, { Component, ErrorInfo, ReactNode } from "react";
import { Button } from "./ui";
import { AlertTriangle, Copy } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ error, errorInfo });
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  copyDiagnostics = () => {
    const { error, errorInfo } = this.state;
    const diagnostics = {
      error: error?.message,
      stack: error?.stack,
      componentStack: errorInfo?.componentStack,
      timestamp: new Date().toISOString()
    };
    navigator.clipboard.writeText(JSON.stringify(diagnostics, null, 2));
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-full flex items-center justify-center bg-iris-bg-base">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-8 max-w-md w-full">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-full bg-iris-danger/20 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-iris-danger" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-iris-text">Something went wrong</h2>
                <p className="text-sm text-iris-text-dim">IRIS encountered an unexpected error</p>
              </div>
            </div>
            <div className="bg-iris-bg-base border border-iris-border rounded p-3 mb-4 max-h-40 overflow-auto">
              <pre className="text-xs text-iris-text-dim font-mono">
                {this.state.error?.message}
              </pre>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={this.copyDiagnostics} className="flex-1">
                <Copy className="w-4 h-4 mr-2" />
                Copy Diagnostics
              </Button>
              <Button onClick={() => window.location.reload()} className="flex-1">
                Reload
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
