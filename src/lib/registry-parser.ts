import { getRegistryUrlType, isValidUrl } from "./utils";

/**
 * A file in a shadcn registry item
 */
export type RegistryFile = {
  path: string;
  content?: string;
  type: string;
  target?: string;
};

/**
 * A shadcn registry item (single component/block)
 */
export type RegistryItem = {
  $schema?: string;
  name: string;
  type: string;
  description?: string;
  author?: string;
  registryDependencies?: string[];
  dependencies?: string[];
  files: RegistryFile[];
  categories?: string[];
};

/**
 * A full shadcn registry (contains multiple items)
 */
export type FullRegistry = {
  $schema?: string;
  name: string;
  homepage?: string;
  items: RegistryItem[];
};

/**
 * Registry index item (from /r/index.json)
 */
export type RegistryIndexItem = {
  name: string;
  type: string;
  dependencies?: string[];
  registryDependencies?: string[];
  files: { path: string; type: string }[];
};

/**
 * Detected registry info
 */
export type RegistryInfo = {
  type: "shadcn-official" | "custom-registry" | "single-item";
  baseUrl: string;
  style?: string;
  availableComponents: string[];
};

/**
 * Fetch a single registry item from a URL
 */
export async function fetchRegistryItem(url: string): Promise<RegistryItem> {
  if (!isValidUrl(url)) {
    throw new Error(`Invalid URL: ${url}`);
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch registry item: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();
  return data as RegistryItem;
}

/**
 * Fetch registry index to get list of available components
 */
export async function fetchRegistryIndex(
  baseUrl: string,
): Promise<RegistryIndexItem[]> {
  const indexUrl = baseUrl.endsWith("/")
    ? `${baseUrl}index.json`
    : `${baseUrl}/index.json`;

  const response = await fetch(indexUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch registry index: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();
  return data as RegistryIndexItem[];
}

/**
 * Fetch a full registry (contains multiple items with inline content)
 */
export async function fetchFullRegistry(url: string): Promise<FullRegistry> {
  if (!isValidUrl(url)) {
    throw new Error(`Invalid URL: ${url}`);
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `Failed to fetch registry: ${response.status} ${response.statusText}`,
    );
  }

  const data = await response.json();
  return data as FullRegistry;
}

/**
 * Detect what kind of registry URL this is and extract info
 */
export async function detectRegistry(url: string): Promise<RegistryInfo> {
  const urlType = getRegistryUrlType(url);

  // Single item URL (ends with .json but not registry.json or index.json)
  if (urlType === "single-item") {
    return {
      type: "single-item",
      baseUrl: url,
      availableComponents: [],
    };
  }

  // Check if it's the official shadcn registry
  if (url.includes("ui.shadcn.com/r")) {
    // Extract style if present in URL
    const styleMatch = url.match(/\/styles\/([^/]+)/);
    const style = styleMatch ? styleMatch[1] : "new-york";

    const baseUrl = "https://ui.shadcn.com/r";

    try {
      const index = await fetchRegistryIndex(baseUrl);
      const componentNames = index.map((item) => item.name);

      return {
        type: "shadcn-official",
        baseUrl,
        style,
        availableComponents: componentNames,
      };
    } catch {
      return {
        type: "shadcn-official",
        baseUrl,
        style,
        availableComponents: [],
      };
    }
  }

  // Custom registry (registry.json)
  if (urlType === "full-registry") {
    try {
      const registry = await fetchFullRegistry(url);
      const baseUrl = url.replace(/\/registry\.json$/, "");

      // Check if items have content inline
      const hasInlineContent = registry.items.some((item) =>
        item.files?.some((f) => f.content),
      );

      const componentNames = registry.items
        .filter((item) => item.files && item.files.length > 0)
        .map((item) => item.name);

      return {
        type: "custom-registry",
        baseUrl,
        availableComponents: componentNames,
      };
    } catch (e) {
      throw new Error(`Failed to parse registry: ${e}`);
    }
  }

  // Base URL - try to discover
  const baseUrl = url.endsWith("/") ? url.slice(0, -1) : url;

  // Try index.json first (shadcn pattern)
  try {
    const index = await fetchRegistryIndex(baseUrl);
    const componentNames = index.map((item) => item.name);

    return {
      type: url.includes("ui.shadcn.com")
        ? "shadcn-official"
        : "custom-registry",
      baseUrl,
      style: "new-york",
      availableComponents: componentNames,
    };
  } catch {
    // Try registry.json
    try {
      const registry = await fetchFullRegistry(`${baseUrl}/registry.json`);
      const componentNames = registry.items
        .filter((item) => item.files && item.files.length > 0)
        .map((item) => item.name);

      return {
        type: "custom-registry",
        baseUrl,
        availableComponents: componentNames,
      };
    } catch {
      throw new Error(
        `Could not discover registry at ${url}. Please provide a valid registry URL.`,
      );
    }
  }
}

/**
 * Build the URL for fetching a specific component from shadcn
 */
export function buildComponentUrl(
  baseUrl: string,
  componentName: string,
  style: string = "new-york",
): string {
  // For shadcn official registry
  if (baseUrl.includes("ui.shadcn.com")) {
    return `${baseUrl}/styles/${style}/${componentName}.json`;
  }

  // For custom registries, try common patterns
  return `${baseUrl}/${componentName}.json`;
}

/**
 * Fetch multiple components from a registry
 */
export async function fetchComponents(
  registryInfo: RegistryInfo,
  componentNames: string[],
): Promise<RegistryItem[]> {
  const items: RegistryItem[] = [];
  const errors: string[] = [];

  // Fetch in batches to avoid overwhelming the server
  const batchSize = 5;
  for (let i = 0; i < componentNames.length; i += batchSize) {
    const batch = componentNames.slice(i, i + batchSize);

    const results = await Promise.allSettled(
      batch.map(async (name) => {
        const url = buildComponentUrl(
          registryInfo.baseUrl,
          name,
          registryInfo.style,
        );
        return fetchRegistryItem(url);
      }),
    );

    for (let j = 0; j < results.length; j++) {
      const result = results[j];
      if (result.status === "fulfilled") {
        items.push(result.value);
      } else {
        errors.push(`${batch[j]}: ${result.reason}`);
      }
    }
  }

  if (items.length === 0 && errors.length > 0) {
    throw new Error(`Failed to fetch any components: ${errors.join(", ")}`);
  }

  return items;
}

/**
 * Parse a registry URL and fetch the appropriate data
 */
export async function parseRegistryUrl(
  url: string,
  selectedComponents?: string[],
): Promise<{
  type: "single-item" | "full-registry";
  items: RegistryItem[];
  registryInfo: RegistryInfo;
}> {
  const registryInfo = await detectRegistry(url);

  // Single item - just fetch it
  if (registryInfo.type === "single-item") {
    const item = await fetchRegistryItem(url);
    return {
      type: "single-item",
      items: [item],
      registryInfo,
    };
  }

  // Full registry - fetch selected or all components
  const componentsToFetch =
    selectedComponents && selectedComponents.length > 0
      ? selectedComponents
      : registryInfo.availableComponents;

  if (componentsToFetch.length === 0) {
    return {
      type: "full-registry",
      items: [],
      registryInfo,
    };
  }

  const items = await fetchComponents(registryInfo, componentsToFetch);

  return {
    type: "full-registry",
    items,
    registryInfo,
  };
}

/**
 * Find the main component file in a registry item
 * Prioritizes files that look like the main component (not page.tsx, not hooks, etc.)
 */
export function findMainComponentFile(item: RegistryItem): RegistryFile | null {
  const files = item.files || [];

  // Filter to files that have content
  const filesWithContent = files.filter((f) => f.content);

  if (filesWithContent.length === 0) {
    return null;
  }

  // First, look for files in a components directory
  const componentFiles = filesWithContent.filter(
    (f) =>
      f.path.includes("/components/") &&
      f.path.endsWith(".tsx") &&
      !f.path.includes(".test.") &&
      !f.path.includes(".spec."),
  );

  if (componentFiles.length > 0) {
    // Prefer files that match the item name or contain "form"
    const matchingFile = componentFiles.find(
      (f) =>
        f.path.includes(item.name) ||
        f.path.toLowerCase().includes("form") ||
        f.path.toLowerCase().includes("card"),
    );
    return matchingFile || componentFiles[0];
  }

  // Fall back to any tsx file that's not a page
  const tsxFiles = filesWithContent.filter(
    (f) =>
      f.path.endsWith(".tsx") &&
      !f.path.includes("page.tsx") &&
      !f.path.includes("layout.tsx"),
  );

  return tsxFiles[0] || filesWithContent[0];
}
