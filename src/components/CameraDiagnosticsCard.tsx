import { AlertTriangle, Check, Copy, ExternalLink, Terminal } from 'lucide-react';
import { useState } from 'react';
import type { CameraErrorDetails } from '../vision/handTracker.ts';

interface CameraDiagnosticsCardProps {
  error: CameraErrorDetails;
  compact?: boolean;
  onRetry?: () => void;
}

export function CameraDiagnosticsCard({
  error,
  compact = false,
  onRetry,
}: CameraDiagnosticsCardProps) {
  const [copied, setCopied] = useState(false);
  const appUrl = typeof window !== 'undefined' ? window.location.href : '';

  const showStandaloneGuide =
    error.isEmbeddedIframe ||
    error.status === 'iframe-blocked' ||
    error.status === 'permission-denied' ||
    error.status === 'unsupported' ||
    error.status === 'insecure-context';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may also be restricted inside sandboxed iframes
    }
  };

  return (
    <div
      className={`camera-diag-card ${compact ? 'camera-diag-card--compact' : ''}`}
      role="alert"
    >
      <div className="camera-diag-card__head">
        <AlertTriangle size={15} />
        <strong>{error.title}</strong>
      </div>

      <p className="camera-diag-card__msg">{error.message}</p>
      <p className="camera-diag-card__hint">{error.troubleshooting}</p>

      <div className="camera-diag-card__detail mono">
        <strong>{error.errorName}:</strong> {error.technicalDetail}
      </div>

      {showStandaloneGuide && (
        <>
          <div className="camera-diag-card__actions">
            <a
              href={appUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--secondary btn--sm"
            >
              <ExternalLink size={13} />
              Open Standalone Tab
            </a>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleCopyUrl}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied URL' : 'Copy URL'}
            </button>
          </div>
          {!compact && (
            <div className="camera-diag-card__local mono">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <Terminal size={13} />
                <span>Or run locally on your laptop:</span>
              </div>
              <code>npm install &amp;&amp; npm run dev</code> → open <code>http://localhost:3000</code> in Chrome or Edge.
            </div>
          )}
        </>
      )}

      {onRetry && (
        <div className="camera-diag-card__retry">
          <button type="button" className="btn btn--primary btn--sm" onClick={onRetry}>
            Retry Camera
          </button>
        </div>
      )}
    </div>
  );
}
