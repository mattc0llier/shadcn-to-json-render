"use client";

/**
 * Preview Panel
 *
 * Container for json-render Renderer
 * Displays live preview of converted components
 */

import { Renderer, JSONUIProvider } from "@json-render/react";
import { previewRegistry } from "./preview-registry";
import { useEffect, useRef, useState } from "react";
import type { UITree } from "@json-render/core";

type PreviewPanelProps = {
  url: string;
  selectedComponents?: string[];
  shouldStart: boolean;
  onReset?: () => void;
};

export function PreviewPanel({
  url,
  selectedComponents,
  shouldStart,
  onReset,
}: PreviewPanelProps) {
  const [tree, setTree] = useState<UITree | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const hasStarted = useRef(false);

  useEffect(() => {
    if (shouldStart && !hasStarted.current) {
      hasStarted.current = true;
      startPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldStart, url, selectedComponents]);

  // Reset when onReset is called
  useEffect(() => {
    if (onReset) {
      return () => {
        setTree(null);
        setIsStreaming(false);
        setError(null);
        hasStarted.current = false;
      };
    }
  }, [onReset]);

  const startPreview = async () => {
    setIsStreaming(true);
    setError(null);

    try {
      const response = await fetch("/api/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url,
          selectedComponents,
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("No response body");
      }

      const decoder = new TextDecoder();
      let buffer = "";

      // Initialize tree state
      const elements: Record<string, any> = {};
      let rootKey: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;

          try {
            const patch = JSON.parse(line);
            console.log("Preview patch:", patch);

            // Handle JSON patch operations
            if (patch.op === "set" && patch.path === "/root") {
              rootKey = patch.value;
              console.log("Set root:", rootKey);
            } else if (patch.op === "add") {
              if (patch.path.startsWith("/elements/")) {
                // Check if adding to children array
                if (patch.path.includes("/children/-")) {
                  const parentKey = patch.path.split("/elements/")[1].split("/children/")[0];
                  if (!elements[parentKey]) {
                    elements[parentKey] = { key: parentKey, type: "Container", props: {}, children: [] };
                  }
                  if (!elements[parentKey].children) {
                    elements[parentKey].children = [];
                  }
                  elements[parentKey].children.push(patch.value);
                  console.log(`Added child ${patch.value} to ${parentKey}`);
                } else {
                  // Adding a new element
                  const key = patch.path.split("/elements/")[1];
                  elements[key] = patch.value;
                  console.log("Added element:", key, patch.value);
                }
              }
            }

            // Update tree
            if (rootKey && elements[rootKey]) {
              const newTree = {
                root: rootKey,
                elements: { ...elements },
              };
              console.log("Updating tree:", newTree);
              setTree(newTree);
            }
          } catch (e) {
            console.warn("Failed to parse JSONL line:", line, e);
          }
        }
      }

      setIsStreaming(false);
    } catch (err) {
      console.error("Preview error:", err);
      setError(err instanceof Error ? err : new Error("Unknown error"));
      setIsStreaming(false);
    }
  };

  if (error) {
    return (
      <div className="p-4 border border-red-500 rounded bg-red-50 dark:bg-red-950/20">
        <h3 className="font-semibold text-red-700 dark:text-red-400 mb-2">
          Preview Error
        </h3>
        <p className="text-sm text-red-600 dark:text-red-300">
          {error.message || "Failed to load preview"}
        </p>
        {error.message && (
          <details className="mt-2">
            <summary className="text-xs text-red-500 cursor-pointer">
              Details
            </summary>
            <pre className="text-xs mt-1 overflow-auto">
              {JSON.stringify(error, null, 2)}
            </pre>
          </details>
        )}
      </div>
    );
  }

  if (!tree && !isStreaming) {
    return (
      <div className="flex items-center justify-center h-full p-8 text-center">
        <div className="max-w-md">
          <div className="text-4xl mb-4">👀</div>
          <h3 className="text-lg font-semibold mb-2">Live Preview</h3>
          <p className="text-sm text-muted-foreground">
            Preview will appear here as components are converted. Select
            components and click Convert to get started.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="preview-container">
      {isStreaming && (
        <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded">
          <div className="flex items-center gap-2">
            <div className="spinner" />
            <p className="text-sm text-blue-700 dark:text-blue-300">
              Streaming preview...
            </p>
          </div>
        </div>
      )}

      {tree ? (
        <div className="space-y-4">
          <JSONUIProvider registry={previewRegistry} initialData={{}}>
            <Renderer tree={tree} registry={previewRegistry} />
          </JSONUIProvider>
        </div>
      ) : (
        <div className="p-4 text-center text-muted-foreground">
          <p className="text-sm">Waiting for components...</p>
        </div>
      )}
    </div>
  );
}
