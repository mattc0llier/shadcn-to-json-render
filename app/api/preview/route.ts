import { parseRegistryUrl, findMainComponentFile } from "@/src/lib/registry-parser";
import { analyzeComponent } from "@/src/lib/component-analyzer";
import { generateJsonRenderTree } from "@/src/lib/json-render-tree-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/preview
 *
 * Streams json-render tree as JSONL patches
 * Accepts: { url: string, selectedComponents?: string[] }
 * Returns: JSONL stream of JSON patch operations
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { url, selectedComponents } = body;

    if (!url) {
      return new Response(
        JSON.stringify({ error: "URL is required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Parse registry and fetch components
          const { items } = await parseRegistryUrl(url, selectedComponents);

          // Initialize preview container
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                op: "set",
                path: "/root",
                value: "preview-container",
              }) + "\n"
            )
          );

          // Add preview container element
          controller.enqueue(
            encoder.encode(
              JSON.stringify({
                op: "add",
                path: "/elements/preview-container",
                value: {
                  key: "preview-container",
                  type: "Container",
                  props: {},
                  children: [],
                },
              }) + "\n"
            )
          );

          // Process each component
          for (const item of items) {
            const componentFile = findMainComponentFile(item);

            if (!componentFile?.content) {
              continue;
            }

            try {
              // Analyze component
              const analysis = analyzeComponent(componentFile.content);

              // Generate json-render tree elements
              const treeElements = generateJsonRenderTree(item.name, analysis);

              // Add each element to the tree
              for (const element of treeElements) {
                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({
                      op: "add",
                      path: `/elements/${element.key}`,
                      value: element,
                    }) + "\n"
                  )
                );
              }

              // Add root element to preview container children
              if (treeElements.length > 0) {
                controller.enqueue(
                  encoder.encode(
                    JSON.stringify({
                      op: "add",
                      path: "/elements/preview-container/children/-",
                      value: treeElements[0].key,
                    }) + "\n"
                  )
                );
              }
            } catch (error) {
              console.error(`Failed to process component ${item.name}:`, error);
              // Continue with other components
            }
          }

          controller.close();
        } catch (error) {
          console.error("Preview stream error:", error);
          controller.error(error);
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });
  } catch (error) {
    console.error("Preview API error:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
