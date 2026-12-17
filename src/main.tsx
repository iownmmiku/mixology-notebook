import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { prepareApiKey } from './keyVault';
import { bakeGrain } from './grain';
// Print typefaces, bundled so the app looks the same offline on every device (SIL OFL 1.1).
import '@fontsource-variable/noto-serif-sc/wght.css';
import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import '@fontsource/im-fell-english-sc/400.css';
import './styles.css';
// Other looks, switched by <html data-theme> (src/theme.ts).
import './themes/goddess.css';

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string; stack: string }> {
  state = { hasError: false, message: '', stack: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message, stack: error.stack || '' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App crashed:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            background: '#efe5cf',
            color: '#221d17',
            padding: 24,
            textAlign: 'center',
            fontFamily: '"Noto Serif SC", "Songti SC", serif',
          }}
        >
          <h1 style={{ fontSize: 20, margin: 0 }}>界面出现异常</h1>
          <p style={{ margin: 0, fontSize: 13, color: '#5f5546' }}>重新加载后再试。若本地数据异常，请使用“我的手册”中的备份恢复；此操作不会清除数据。</p>
          <pre style={{ margin: 0, fontSize: 10, color: '#c63d28', maxWidth: 360, overflow: 'auto', textAlign: 'left', whiteSpace: 'pre-wrap' }}>{`${this.state.message}\n${this.state.stack}`}</pre>
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '11px 26px', borderRadius: 0, border: 0, background: '#c63d28', color: '#efe5cf', fontSize: 14, cursor: 'pointer' }}
          >
            重新加载
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Read the API key from the system's encrypted store first (a few ms); never
// hold up the app for long if that store does not answer.
void Promise.race([
  prepareApiKey().catch(() => undefined),
  new Promise((resolve) => setTimeout(resolve, 3000)),
]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
  // After the first screen is up: swap the paper texture for cheaper bitmaps.
  setTimeout(() => void bakeGrain(), 300);
});
