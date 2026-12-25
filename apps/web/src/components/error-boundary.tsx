"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportError } from "@/lib/report-error";

interface Props {
  /** Study-desk module name, e.g. "video-grid". Used for Sentry tags and the fallback copy. */
  name: string;
  /** Human label shown to the student, e.g. "Pomodoro timer". */
  label: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Isolates one study-desk module. If it throws, only this panel is replaced;
 * the rest of the desk keeps running.
 */
export class ModuleBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: Error, _info: ErrorInfo): void {
    reportError(error, this.props.name);
  }

  private retry = () => this.setState({ failed: false });

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="rounded-2xl border border-oak/30 bg-parchment-deep p-5 text-espresso"
      >
        <p className="font-semibold">The {this.props.label} stopped working.</p>
        <p className="mt-1 text-sm text-espresso/75">
          The rest of your desk is unaffected. Reload this panel to continue.
        </p>
        <button
          type="button"
          onClick={this.retry}
          className="mt-3 rounded-full bg-espresso px-4 py-2 text-sm font-semibold text-parchment"
        >
          Reload {this.props.label}
        </button>
      </div>
    );
  }
}
