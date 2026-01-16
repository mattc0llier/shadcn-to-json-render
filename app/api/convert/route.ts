import { NextRequest, NextResponse } from "next/server";
import {
  parseRegistryUrl,
  findMainComponentFile,
  detectRegistry,
  type RegistryItem,
  type RegistryInfo,
} from "@/src/lib/registry-parser";
import { analyzeComponent } from "@/src/lib/component-analyzer";
import {
  generateAllFiles,
  type GeneratedFile,
} from "@/src/lib/json-render-generator";

export type ConvertRequest = {
  url: string;
  selectedComponents?: string[]; // For full registries, which items to convert
};

export type ConvertResponse = {
  success: boolean;
  items: {
    name: string;
    files: GeneratedFile[];
  }[];
  registryInfo?: RegistryInfo;
  error?: string;
};

// API to detect registry and list available components
export async function GET(
  request: NextRequest,
): Promise<
  NextResponse<{
    success: boolean;
    registryInfo?: RegistryInfo;
    error?: string;
  }>
> {
  const url = request.nextUrl.searchParams.get("url");

  if (!url) {
    return NextResponse.json(
      { success: false, error: "URL parameter is required" },
      { status: 400 },
    );
  }

  try {
    const registryInfo = await detectRegistry(url);
    return NextResponse.json({ success: true, registryInfo });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
): Promise<NextResponse<ConvertResponse>> {
  try {
    const body = (await request.json()) as ConvertRequest;
    const { url, selectedComponents } = body;

    if (!url) {
      return NextResponse.json(
        { success: false, items: [], error: "URL is required" },
        { status: 400 },
      );
    }

    // Parse the registry URL and fetch components
    const { type, items, registryInfo } = await parseRegistryUrl(
      url,
      selectedComponents,
    );

    // Convert each item
    const results: ConvertResponse["items"] = [];

    for (const item of items) {
      // Find the main component file
      const mainFile = findMainComponentFile(item);

      if (!mainFile || !mainFile.content) {
        // Skip items without a usable component file
        continue;
      }

      // Analyze the component
      const analysis = analyzeComponent(mainFile.content);

      // Generate json-render files
      const files = generateAllFiles(item.name, mainFile.content, analysis);

      results.push({
        name: item.name,
        files,
      });
    }

    return NextResponse.json({
      success: true,
      items: results,
      registryInfo,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, items: [], error: message },
      { status: 500 },
    );
  }
}
