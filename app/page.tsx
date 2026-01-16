"use client";

import { useState, useCallback } from "react";
import JSZip from "jszip";
import type { RegistryInfo } from "@/src/lib/registry-parser";
import { SplitPaneLayout } from "./components/split-pane-layout";
import { PreviewPanel } from "./components/preview-panel";

type FileState = {
  [key: string]: boolean;
};

type Step = "input" | "select" | "converting" | "results";

type ProgressItem = {
  component: string;
  status: "fetching" | "converted" | "skipped" | "error";
  message?: string;
  filesCount?: number;
  inputs?: number;
  forms?: number;
  buttons?: number;
};

type ConvertedItem = {
  name: string;
  files: Array<{ name: string; content: string }>;
};

export default function Home() {
  const [url, setUrl] = useState("");
  const [step, setStep] = useState<Step>("input");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registryInfo, setRegistryInfo] = useState<RegistryInfo | null>(null);
  const [selectedComponents, setSelectedComponents] = useState<Set<string>>(
    new Set(),
  );
  const [results, setResults] = useState<ConvertedItem[] | null>(null);
  const [expandedFiles, setExpandedFiles] = useState<FileState>({});

  // Streaming progress state
  const [progress, setProgress] = useState<ProgressItem[]>([]);
  const [progressStats, setProgressStats] = useState({
    current: 0,
    total: 0,
    converted: 0,
    failed: 0,
    skipped: 0,
  });

  const handleDetect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;

    setLoading(true);
    setError(null);
    setRegistryInfo(null);
    setResults(null);
    setProgress([]);

    try {
      const detectResponse = await fetch(
        `/api/convert?url=${encodeURIComponent(url.trim())}`,
      );
      const detectData = await detectResponse.json();

      if (!detectData.success) {
        setError(detectData.error || "Failed to detect registry");
        setStep("input");
        return;
      }

      const info: RegistryInfo = detectData.registryInfo;
      setRegistryInfo(info);

      if (info.type === "single-item") {
        await convertWithStreaming([]);
      } else {
        setSelectedComponents(new Set(info.availableComponents));
        setStep("select");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch");
      setStep("input");
    } finally {
      setLoading(false);
    }
  };

  const convertWithStreaming = useCallback(
    async (components: string[]) => {
      setStep("converting");
      setLoading(true);
      setError(null);
      setProgress([]);
      setProgressStats({
        current: 0,
        total: components.length || 1,
        converted: 0,
        failed: 0,
        skipped: 0,
      });

      try {
        const response = await fetch("/api/convert/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: url.trim(),
            selectedComponents: components.length > 0 ? components : undefined,
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("No response body");

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          // Parse SSE data events
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              try {
                const jsonStr = line.slice(6);
                const event = JSON.parse(jsonStr);
                handleStreamEvent(event);
              } catch {
                // Skip malformed lines
              }
            }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Stream failed");
        setStep("input");
      } finally {
        setLoading(false);
      }
    },
    [url],
  );

  const handleStreamEvent = (event: Record<string, unknown>) => {
    const type = event.type as string;

    switch (type) {
      case "registry-detected":
        setProgressStats((prev) => ({
          ...prev,
          total: (event.totalComponents as number) || prev.total,
        }));
        break;

      case "fetching":
        setProgress((prev) => [
          ...prev.filter((p) => p.component !== event.component),
          {
            component: event.component as string,
            status: "fetching",
          },
        ]);
        setProgressStats((prev) => ({
          ...prev,
          current: event.index as number,
          total: event.total as number,
        }));
        break;

      case "converted":
        setProgress((prev) =>
          prev.map((p) =>
            p.component === event.component
              ? {
                  ...p,
                  status: "converted" as const,
                  filesCount: event.filesCount as number,
                  inputs: event.inputs as number,
                  forms: event.forms as number,
                  buttons: event.buttons as number,
                }
              : p,
          ),
        );
        setProgressStats((prev) => ({
          ...prev,
          converted: prev.converted + 1,
        }));
        break;

      case "skipped":
        setProgress((prev) =>
          prev.map((p) =>
            p.component === event.component
              ? {
                  ...p,
                  status: "skipped" as const,
                  message: event.reason as string,
                }
              : p,
          ),
        );
        setProgressStats((prev) => ({
          ...prev,
          skipped: prev.skipped + 1,
        }));
        break;

      case "error":
        setProgress((prev) =>
          prev.map((p) =>
            p.component === event.component
              ? {
                  ...p,
                  status: "error" as const,
                  message: event.error as string,
                }
              : p,
          ),
        );
        setProgressStats((prev) => ({
          ...prev,
          failed: prev.failed + 1,
        }));
        break;

      case "complete":
        const results = event.results as ConvertedItem[] | undefined;
        if (results && results.length > 0) {
          setResults(results);
          setStep("results");
          if (results[0]?.files?.[0]) {
            setExpandedFiles({
              [`${results[0].name}-${results[0].files[0].name}`]: true,
            });
          }
        } else {
          setStep("results");
          setResults([]);
        }
        break;

      case "fatal-error":
        setError(event.error as string);
        setStep("input");
        break;
    }
  };

  const handleConvertSelected = () => {
    const components = Array.from(selectedComponents);
    convertWithStreaming(components);
  };

  const toggleComponent = (name: string) => {
    setSelectedComponents((prev) => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  const selectAll = () => {
    if (registryInfo) {
      setSelectedComponents(new Set(registryInfo.availableComponents));
    }
  };

  const selectNone = () => {
    setSelectedComponents(new Set());
  };

  const toggleFile = (itemName: string, fileName: string) => {
    const key = `${itemName}-${fileName}`;
    setExpandedFiles((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleDownloadZip = async () => {
    if (!results || results.length === 0) return;

    const zip = new JSZip();

    for (const item of results) {
      const folder = zip.folder(item.name);
      if (!folder) continue;

      for (const file of item.files) {
        folder.file(file.name, file.content);
      }
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const downloadUrl = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = "json-render-components.zip";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);
  };

  const handleReset = () => {
    setStep("input");
    setResults(null);
    setRegistryInfo(null);
    setSelectedComponents(new Set());
    setError(null);
    setProgress([]);
    setProgressStats({
      current: 0,
      total: 0,
      converted: 0,
      failed: 0,
      skipped: 0,
    });
  };

  const getStatusIcon = (status: ProgressItem["status"]) => {
    switch (status) {
      case "fetching":
        return "⏳";
      case "converted":
        return "✓";
      case "skipped":
        return "○";
      case "error":
        return "✗";
    }
  };

  const getStatusClass = (status: ProgressItem["status"]) => {
    switch (status) {
      case "fetching":
        return "status-fetching";
      case "converted":
        return "status-converted";
      case "skipped":
        return "status-skipped";
      case "error":
        return "status-error";
    }
  };

  const suggestedUrls = [
    { label: "shadcn/ui", url: "https://ui.shadcn.com/r" },
    { label: "8bitcn", url: "https://www.8bitcn.com/r/registry.json" },
    { label: "ElevenLabs", url: "https://ui.elevenlabs.io/r/registry.json" },
  ];

  const handleSuggestedUrl = (suggestedUrl: string) => {
    setUrl(suggestedUrl);
    // Submit the form programmatically
    const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
    setUrl(suggestedUrl);
    // We need to trigger detection after state updates
    setTimeout(() => {
      const form = document.querySelector("form");
      if (form) form.requestSubmit();
    }, 0);
  };

  return (
    <div className="container">
      <header className="header">
        <h1>shadcn to json-render</h1>
        <p>Convert shadcn registry components to json-render catalogues</p>
      </header>

      {/* Step 1: URL Input */}
      {step === "input" && (
        <>
          <form className="form" onSubmit={handleDetect}>
            <input
              type="text"
              className="input"
              placeholder="https://ui.shadcn.com/r or https://ui.shadcn.com/r/styles/new-york/login-04.json"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
            <button type="submit" className="button" disabled={loading}>
              {loading ? "Detecting..." : "Load Registry"}
            </button>
          </form>
          <div className="suggested-urls">
            <span className="suggested-label">Try:</span>
            {suggestedUrls.map((item) => (
              <button
                key={item.url}
                type="button"
                className="suggested-url"
                onClick={() => handleSuggestedUrl(item.url)}
                disabled={loading}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* AI Generation Section */}
          <div className="ai-generation-section">
            <div className="section-divider">
              <span className="divider-text">or generate with AI</span>
            </div>

            <div className="ai-prompt-container">
              <input
                type="text"
                className="input"
                placeholder="Describe the UI you want to generate..."
                disabled={true}
              />
              <button type="button" className="button" disabled={true}>
                Generate with AI
              </button>
            </div>

            <div className="suggested-prompts">
              <span className="suggested-label">Example prompts:</span>
              <button
                type="button"
                className="suggested-prompt"
                disabled={true}
              >
                Create a dashboard with user stats
              </button>
              <button
                type="button"
                className="suggested-prompt"
                disabled={true}
              >
                Build a login form with email and password
              </button>
              <button
                type="button"
                className="suggested-prompt"
                disabled={true}
              >
                Design a settings page with tabs
              </button>
              <button
                type="button"
                className="suggested-prompt"
                disabled={true}
              >
                Make a product card with image and price
              </button>
            </div>

            <p className="ai-notice">
              ⚠️ AI generation coming soon! This will use shadcn components as building blocks to create complete UIs from your descriptions.
            </p>
          </div>
        </>
      )}

      {/* Step 2: Component Selection */}
      {step === "select" && registryInfo && (
        <div className="selection-panel">
          <div className="selection-header">
            <div>
              <h2>Select Components</h2>
              <p className="selection-info">
                Found {registryInfo.availableComponents.length} components in{" "}
                {registryInfo.type === "shadcn-official"
                  ? "shadcn/ui"
                  : "registry"}
                {registryInfo.style && ` (${registryInfo.style} style)`}
              </p>
            </div>
            <div className="selection-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={selectAll}
              >
                Select All
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={selectNone}
              >
                Select None
              </button>
            </div>
          </div>

          <div className="component-grid">
            {registryInfo.availableComponents.map((name) => (
              <label key={name} className="component-checkbox">
                <input
                  type="checkbox"
                  checked={selectedComponents.has(name)}
                  onChange={() => toggleComponent(name)}
                />
                <span>{name}</span>
              </label>
            ))}
          </div>

          <div className="selection-footer">
            <button
              type="button"
              className="button button-secondary"
              onClick={handleReset}
            >
              Back
            </button>
            <button
              type="button"
              className="button"
              onClick={handleConvertSelected}
              disabled={selectedComponents.size === 0}
            >
              Convert {selectedComponents.size} Component
              {selectedComponents.size !== 1 ? "s" : ""}
            </button>
          </div>
        </div>
      )}

      {/* Step 2.5: Converting with Progress */}
      {step === "converting" && (
        <SplitPaneLayout
          left={
            <div className="progress-panel">
              <div className="progress-header">
                <h2>Converting Components</h2>
                <p className="progress-stats">
                  {progressStats.current} / {progressStats.total} processed
                  {progressStats.converted > 0 && (
                    <span className="stat-converted">
                      {" "}
                      · {progressStats.converted} converted
                    </span>
                  )}
                  {progressStats.skipped > 0 && (
                    <span className="stat-skipped">
                      {" "}
                      · {progressStats.skipped} skipped
                    </span>
                  )}
                  {progressStats.failed > 0 && (
                    <span className="stat-failed">
                      {" "}
                      · {progressStats.failed} failed
                    </span>
                  )}
                </p>
              </div>

              <div className="progress-bar-container">
                <div
                  className="progress-bar"
                  style={{
                    width: `${(progressStats.current / Math.max(progressStats.total, 1)) * 100}%`,
                  }}
                />
              </div>

              <div className="progress-list">
                {progress.map((item) => (
                  <div
                    key={item.component}
                    className={`progress-item ${getStatusClass(item.status)}`}
                  >
                    <span className="progress-icon">
                      {getStatusIcon(item.status)}
                    </span>
                    <span className="progress-name">{item.component}</span>
                    {item.status === "converted" && (
                      <span className="progress-details">
                        {item.filesCount} files
                        {item.inputs ? ` · ${item.inputs} inputs` : ""}
                        {item.forms ? ` · ${item.forms} forms` : ""}
                      </span>
                    )}
                    {item.status === "skipped" && item.message && (
                      <span className="progress-details">{item.message}</span>
                    )}
                    {item.status === "error" && item.message && (
                      <span className="progress-details">{item.message}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          }
          right={
            <PreviewPanel
              url={url}
              selectedComponents={Array.from(selectedComponents)}
              shouldStart={true}
            />
          }
        />
      )}

      {/* Error State */}
      {error && <div className="error">{error}</div>}

      {/* Step 3: Results */}
      {step === "results" && results && results.length > 0 && (
        <SplitPaneLayout
          left={
            <div className="results">
              <div className="results-header">
                <h2>Generated Files ({results.length} components)</h2>
                <div className="results-actions">
                  <button
                    type="button"
                    className="button button-secondary"
                    onClick={handleReset}
                  >
                    Convert Another
                  </button>
                  <button
                    type="button"
                    className="button"
                    onClick={handleDownloadZip}
                  >
                    Download ZIP
                  </button>
                </div>
              </div>

              {results.map((item) => (
                <div key={item.name} className="item-group">
                  <h3>{item.name}</h3>
                  {item.files.map((file) => {
                    const key = `${item.name}-${file.name}`;
                    const isExpanded = expandedFiles[key] ?? false;

                    return (
                      <div key={file.name} className="file-card">
                        <div
                          className="file-header"
                          onClick={() => toggleFile(item.name, file.name)}
                        >
                          <h3>{file.name}</h3>
                          <span className="expand-icon">
                            {isExpanded ? "▼" : "▶"}
                          </span>
                        </div>
                        <div
                          className={`file-content ${isExpanded ? "" : "collapsed"}`}
                        >
                          <pre>{file.content}</pre>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          }
          right={
            <PreviewPanel
              url={url}
              selectedComponents={Array.from(selectedComponents)}
              shouldStart={true}
            />
          }
        />
      )}

      {step === "results" && results && results.length === 0 && (
        <div className="loading">
          <p>No convertible components found in the registry.</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={handleReset}
            style={{ marginTop: "1rem" }}
          >
            Try Another URL
          </button>
        </div>
      )}
    </div>
  );
}
