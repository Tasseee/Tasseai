import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    try {
      console.error('Tasse AI: Eine Ansicht konnte nicht gerendert werden.', error, info?.componentStack || '');
    } catch {}
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="page-crash" role="alert">
          <div>
            <span className="eyebrow">ANSICHT WIEDERHERSTELLEN</span>
            <h2>Dieser Bereich konnte nicht geladen werden.</h2>
            <p>Deine übrigen Bereiche bleiben verfügbar. Lade diese Ansicht erneut, um es noch einmal zu versuchen.</p>
            <button type="button" onClick={() => this.setState({ hasError: false })}>Ansicht erneut laden</button>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}
