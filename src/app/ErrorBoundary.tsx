import { Component, type ErrorInfo, type ReactNode } from "react";
import appIcon from "../assets/brand/app-icon.png";

interface Props {
  children: ReactNode;
  viewOnly?: boolean;
}

interface State {
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unbehandelter UI-Fehler", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    const viewOnly = this.props.viewOnly;
    return (
      <main className={`fatal-error${viewOnly ? " view-error" : ""}`} role="alert">
        <div className="fatal-error__card">
          <img src={appIcon} alt="" width="72" height="72" />
          <p className="eyebrow">Studienplaner</p>
          <h1>Die Ansicht konnte nicht geladen werden.</h1>
          <p>{viewOnly ? "Du kannst die Ansicht erneut laden oder über die Navigation wechseln." : "Starte die Anwendung neu. Falls der Fehler erneut auftritt, kannst du die technischen Details kopieren."}</p>
          <details>
            <summary>Technische Details</summary>
            <pre>{this.state.error.message}</pre>
          </details>
          <button type="button" onClick={() => { if (viewOnly) this.setState({ error: undefined }); else window.location.reload(); }}>
            {viewOnly ? "Ansicht neu laden" : "Anwendung neu laden"}
          </button>
        </div>
      </main>
    );
  }
}
