import {
  detectRegistry,
  buildComponentUrl,
  fetchRegistryItem,
  findMainComponentFile,
} from "@/src/lib/registry-parser";
import { analyzeComponent } from "@/src/lib/component-analyzer";
import { generateAllFiles } from "@/src/lib/json-render-generator";

type StreamEvent = {
  type: string;
  [key: string]: unknown;
};

function createSSEStream() {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let isClosed = false;

  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      isClosed = true;
    },
  });

  const send = (event: StreamEvent) => {
    if (isClosed) return;
    try {
      const data = `data: ${JSON.stringify(event)}\n\n`;
      controller.enqueue(encoder.encode(data));
    } catch {
      isClosed = true;
    }
  };

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    try {
      controller.close();
    } catch {
      // Already closed
    }
  };

  const isOpen = () => !isClosed;

  return { stream, send, close, isOpen };
}

export async function POST(request: Request) {
  const { url, selectedComponents } = await request.json();

  if (!url) {
    return new Response(JSON.stringify({ error: "URL is required" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { stream, send, close, isOpen } = createSSEStream();

  // Process in background
  (async () => {
    try {
      // Step 1: Detect registry
      send({ type: "status", message: "Detecting registry..." });

      const registryInfo = await detectRegistry(url);

      if (!isOpen()) return;

      send({
        type: "registry-detected",
        registryType: registryInfo.type,
        totalComponents: registryInfo.availableComponents.length,
        style: registryInfo.style,
      });

      // Determine which components to fetch
      const componentsToFetch =
        selectedComponents && selectedComponents.length > 0
          ? selectedComponents
          : registryInfo.type === "single-item"
            ? []
            : registryInfo.availableComponents;

      // For single item, fetch directly
      if (registryInfo.type === "single-item") {
        send({
          type: "fetching",
          component: "single-item",
          index: 1,
          total: 1,
        });

        const item = await fetchRegistryItem(url);
        const mainFile = findMainComponentFile(item);

        if (mainFile?.content) {
          const analysis = analyzeComponent(mainFile.content);
          const files = generateAllFiles(item.name, mainFile.content, analysis);

          send({
            type: "converted",
            component: item.name,
            filesCount: files.length,
            files: files,
          });

          send({
            type: "complete",
            totalConverted: 1,
            totalFailed: 0,
            totalSkipped: 0,
            results: [{ name: item.name, files }],
          });
        } else {
          send({
            type: "complete",
            totalConverted: 0,
            totalFailed: 0,
            totalSkipped: 1,
            results: [],
          });
        }

        close();
        return;
      }

      // Step 2: Fetch and convert each component
      const total = componentsToFetch.length;
      let converted = 0;
      let failed = 0;
      const allFiles: Array<{
        name: string;
        files: Array<{ name: string; content: string }>;
      }> = [];

      for (let i = 0; i < componentsToFetch.length; i++) {
        if (!isOpen()) return;

        const componentName = componentsToFetch[i];

        send({
          type: "fetching",
          component: componentName,
          index: i + 1,
          total,
        });

        try {
          const componentUrl = buildComponentUrl(
            registryInfo.baseUrl,
            componentName,
            registryInfo.style,
          );

          const item = await fetchRegistryItem(componentUrl);
          const mainFile = findMainComponentFile(item);

          if (mainFile?.content) {
            const analysis = analyzeComponent(mainFile.content);
            const files = generateAllFiles(
              item.name,
              mainFile.content,
              analysis,
            );

            allFiles.push({ name: item.name, files });
            converted++;

            send({
              type: "converted",
              component: componentName,
              filesCount: files.length,
              index: i + 1,
              total,
              inputs: analysis.inputs.length,
              forms: analysis.forms.length,
              buttons: analysis.buttons.length,
            });
          } else {
            send({
              type: "skipped",
              component: componentName,
              reason: "No component file with content found",
              index: i + 1,
              total,
            });
          }
        } catch (err) {
          failed++;
          send({
            type: "error",
            component: componentName,
            error: err instanceof Error ? err.message : "Unknown error",
            index: i + 1,
            total,
          });
        }
      }

      // Step 3: Send final results
      send({
        type: "complete",
        totalConverted: converted,
        totalFailed: failed,
        totalSkipped: total - converted - failed,
        results: allFiles,
      });

      close();
    } catch (err) {
      send({
        type: "fatal-error",
        error: err instanceof Error ? err.message : "Unknown error",
      });
      close();
    }
  })();

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
