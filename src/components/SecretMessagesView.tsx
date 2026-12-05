import { ArrowRight, KeyRound, Lock, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';
import { apiClient } from '../services/api.ts';

export function SecretMessagesView() {
  const { showToast } = useGameState();
  const [messages, setMessages] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [promptOpen, setPromptOpen] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unlocked = messages.length > 0;
  const finished = unlocked && currentIndex >= messages.length;

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const data = await apiClient.unlockSecretMessages(codeInput);
      setMessages(data.messages);
      setCurrentIndex(0);
      setPromptOpen(false);
      setCodeInput('');
      showToast('Secret messages unlocked! ❤️');
    } catch (err) {
      setError((err as Error).message || "That code didn't work. Try again! ❤️");
    } finally {
      setSubmitting(false);
    }
  };

  const displayedCount = unlocked
    ? String(Math.min(currentIndex + 1, messages.length)).padStart(2, '0')
    : '00';

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="secret-vault">
          <div className="meta-line" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <span>Protected Vault</span>
            <span className="mono">
              {displayedCount} / {unlocked ? String(messages.length).padStart(2, '0') : '25'}
            </span>
          </div>

          <h1 className="display-title" style={{ margin: '0 0 8px', fontSize: '1.85rem' }}>
            Secret Messages
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            One little message at a time, verified securely through the original secret-message service.
          </p>

          <div className="secret-message-box">
            {!unlocked && !promptOpen && (
              <p className="secret-line" style={{ color: 'var(--text-secondary)', margin: 0 }}>
                Psst... there are messages hidden around this little world. Keep checking in, superhero.
              </p>
            )}

            {!unlocked && promptOpen && (
              <form onSubmit={handleUnlockSubmit}>
                <div className="form-field">
                  <label htmlFor="secret-code-input">
                    Enter the secret code to unlock Spidey&apos;s messages:
                  </label>
                  <input
                    id="secret-code-input"
                    type="password"
                    className="form-input"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder="Enter secret code"
                    autoFocus
                    required
                  />
                </div>
                {error && <div className="form-error">{error}</div>}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="btn btn--primary" disabled={submitting}>
                    <KeyRound size={15} />
                    {submitting ? 'Verifying...' : 'Unlock Messages'}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => {
                      setPromptOpen(false);
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {unlocked && !finished && (
              <>
                <p className="secret-line" style={{ margin: 0 }}>
                  {messages[currentIndex]}
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => setCurrentIndex((idx) => idx + 1)}
                  >
                    {currentIndex === messages.length - 1 ? 'Finish reading' : 'Next message'}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </>
            )}

            {finished && (
              <>
                <p className="secret-line" style={{ margin: 0 }}>
                  That&apos;s all {messages.length} little reminders for you. Keep being your wonderful self, Spidey. ❤️
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => setCurrentIndex(0)}
                  >
                    <RotateCcw size={15} />
                    Read them again
                  </button>
                </div>
              </>
            )}
          </div>

          {!unlocked && !promptOpen && (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setPromptOpen(true)}
            >
              <Lock size={15} />
              Enter Secret Code
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
