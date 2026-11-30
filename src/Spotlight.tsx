import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SkySettings } from "./AppearancePanel";
import { toast } from "./toastManager";
import {
  COMMAND_DOCS,
  getSpotlightSuggestions,
  resolveSpotlightInput,
  tryCalc,
} from "./spotlightEngine";

export interface SpotlightProps {
  settings: SkySettings;
  onChange: (settings: SkySettings) => void;
  onClose: () => void;
  onOpenAppearance: () => void;
  consumePendingChars: () => string;
}

const HELP_CATEGORIES: Array<
  "Search & AI" | "Quick Launch" | "Sky Controls" | "Actions"
> = ["Search & AI", "Quick Launch", "Sky Controls", "Actions"];

export default function Spotlight({
  settings,
  onChange,
  onClose,
  onOpenAppearance,
  consumePendingChars,
}: SpotlightProps) {
  const [query, setQuery] = useState(() => consumePendingChars());
  const [activeIdx, setActiveIdx] = useState(-1);
  const [showHelp, setShowHelp] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const calcResult = useMemo(() => {
    const clean = query.trim().replace(/^=/, "").trim();
    return tryCalc(clean);
  }, [query]);

  const suggestions = useMemo(
    () => getSpotlightSuggestions(query, settings),
    [query, settings]
  );

  const closeSpotlight = () => {
    setQuery("");
    setActiveIdx(-1);
    setShowHelp(false);
    onClose();
  };

  // Synchronous focus on mount + drain any characters typed right before focus landed
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();

    const extra = consumePendingChars();
    if (extra) {
      setQuery((prev) => {
        const next = prev + extra;
        requestAnimationFrame(() => {
          if (inputRef.current) {
            inputRef.current.setSelectionRange(next.length, next.length);
          }
        });
        return next;
      });
    } else {
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, [consumePendingChars]);

  // Catch any buffered chars dispatched before DOM focus settled
  useEffect(() => {
    const sync = () => {
      const extra = consumePendingChars();
      if (extra) {
        setQuery((prev) => prev + extra);
      }
      inputRef.current?.focus();
    };
    window.addEventListener("sky:spotlight-sync", sync);
    return () => window.removeEventListener("sky:spotlight-sync", sync);
  }, [consumePendingChars]);

  const openLink = (url: string, forceNewTab = false) => {
    closeSpotlight();
    const isExtension = window.location.protocol === "chrome-extension:";
    if (isExtension && !forceNewTab) {
      window.location.href = url;
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const copyCalcAndClose = async (value: string) => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      copied = false;
    }
    toast(copied ? `= ${value} (copied)` : `= ${value}`);
    closeSpotlight();
  };

  const executeInput = (rawText: string, forceNewTab = false) => {
    const outcome = resolveSpotlightInput(rawText, settings);
    if (!outcome) return;

    switch (outcome.type) {
      case "clear":
        setQuery("");
        setActiveIdx(-1);
        setShowHelp(false);
        inputRef.current?.focus();
        return;

      case "toggle-help":
        setShowHelp((v) => !v);
        setActiveIdx(-1);
        inputRef.current?.focus();
        return;

      case "open-settings":
        closeSpotlight();
        onOpenAppearance();
        return;

      case "toggle-fullscreen":
        closeSpotlight();
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {
            toast("Fullscreen blocked");
          });
        } else {
          document.exitFullscreen().catch(() => {});
        }
        return;

      case "calc":
        void copyCalcAndClose(outcome.value);
        return;

      case "update-settings":
        onChange(outcome.next);
        toast(outcome.toastMessage);
        closeSpotlight();
        return;

      case "dispatch-event":
        window.dispatchEvent(new Event(outcome.eventName));
        toast(outcome.toastMessage);
        closeSpotlight();
        return;

      case "toast":
        toast(outcome.message);
        closeSpotlight();
        return;

      case "open-url":
        openLink(outcome.url, forceNewTab);
        return;
    }
  };

  const handleInputChange = (nextValue: string) => {
    setQuery(nextValue);
    setActiveIdx(-1);
    const clean = nextValue.trim().replace(/^\//, "").toLowerCase();
    if (showHelp && clean !== "help" && clean !== "?" && clean !== "commands") {
      setShowHelp(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      if (showHelp) {
        setShowHelp(false);
        return;
      }
      closeSpotlight();
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      const target =
        activeIdx >= 0 ? suggestions[activeIdx] : suggestions[0];
      if (target?.autocomplete) {
        setQuery(target.autocomplete);
        setActiveIdx(-1);
        setShowHelp(false);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIdx((prev) =>
          prev + 1 >= suggestions.length ? -1 : prev + 1
        );
      }
      return;
    }

    if (e.key === "ArrowUp") {
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIdx((prev) =>
          prev <= -1
            ? suggestions.length - 1
            : prev === 0
              ? -1
              : prev - 1
        );
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const forceNewTab = e.ctrlKey || e.metaKey;
      const selected = activeIdx >= 0 ? suggestions[activeIdx] : undefined;
      if (selected) {
        executeInput(selected.executeValue, forceNewTab);
      } else {
        executeInput(query, forceNewTab);
      }
    }
  };

  return (
    <div
      className="spotlight-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          closeSpotlight();
        }
      }}
    >
      <div className="spotlight-container" role="dialog" aria-label="Spotlight Command Search">
        <div className="spotlight-input-row">
          <svg
            className="spotlight-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>

          <input
            ref={inputRef}
            autoFocus
            type="text"
            className="spotlight-input"
            placeholder="Search, calculate, or type a command (help, yt, g, clouds, time)..."
            value={query}
            onChange={(e) => handleInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoComplete="off"
          />

          {query && (
            <button
              type="button"
              className="spotlight-clear"
              onClick={() => {
                setQuery("");
                setActiveIdx(-1);
                setShowHelp(false);
                inputRef.current?.focus();
              }}
              title="Clear"
              aria-label="Clear search"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}

          <button
            type="button"
            className="spotlight-badge"
            onClick={() => {
              setShowHelp((v) => !v);
              inputRef.current?.focus();
            }}
            title="Show command list (or type help)"
          >
            ?
          </button>

          <button
            type="button"
            className="spotlight-badge"
            onClick={closeSpotlight}
            title="Close (Esc)"
          >
            ESC
          </button>
        </div>

        {/* Live calculator result preview */}
        {calcResult !== null && (
          <button
            type="button"
            className="spotlight-calc"
            onClick={() => void copyCalcAndClose(calcResult)}
          >
            <span>= {calcResult}</span>
            <span className="spotlight-calc-hint">Enter to copy</span>
          </button>
        )}

        {/* Suggestions dropdown */}
        {!showHelp && suggestions.length > 0 && (
          <ul className="spotlight-suggestions" role="listbox">
            {suggestions.map((s, i) => (
              <li key={s.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === activeIdx}
                  className={`spotlight-suggestion ${i === activeIdx ? "is-active" : ""}`}
                  onMouseEnter={() => setActiveIdx(i)}
                  onClick={(e) => executeInput(s.executeValue, e.ctrlKey || e.metaKey)}
                >
                  <span className="spotlight-sug-label">{s.label}</span>
                  <span className="spotlight-sug-meta">
                    <span className="spotlight-sug-hint">{s.hint}</span>
                    {i === 0 && s.autocomplete && (
                      <span className="spotlight-sug-kbd">Tab</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* Inline help cheatsheet */}
        {showHelp && (
          <div className="spotlight-help">
            {HELP_CATEGORIES.map((cat) => (
              <div key={cat} className="spotlight-help-group">
                <div className="spotlight-help-cat">{cat}</div>
                <div className="spotlight-help-grid">
                  {COMMAND_DOCS.filter((d) => d.category === cat).map((doc) => (
                    <button
                      key={doc.key}
                      type="button"
                      className="spotlight-help-item"
                      onClick={() => {
                        setShowHelp(false);
                        if (doc.takesArg) {
                          setQuery(`${doc.key} `);
                          inputRef.current?.focus();
                        } else {
                          executeInput(doc.key);
                        }
                      }}
                    >
                      <code>{doc.usage}</code>
                      <span>{doc.description}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {settings.aliases.length > 0 && (
              <div className="spotlight-help-group">
                <div className="spotlight-help-cat">Custom Aliases</div>
                <div className="spotlight-help-grid">
                  {settings.aliases.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      className="spotlight-help-item"
                      onClick={() => {
                        setShowHelp(false);
                        setQuery(`${a.key} `);
                        inputRef.current?.focus();
                      }}
                    >
                      <code>{a.key}</code>
                      <span>{a.url.replace(/^https?:\/\//, "")}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
