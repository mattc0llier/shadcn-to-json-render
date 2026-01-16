/**
 * Convert a kebab-case or snake_case name to PascalCase
 * e.g., "login-04" -> "Login04", "my_component" -> "MyComponent"
 */
export function toPascalCase(name: string): string {
  return name
    .split(/[^a-zA-Z0-9]+/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("");
}

/**
 * Convert a kebab-case name to camelCase
 * e.g., "email-input" -> "emailInput"
 */
export function toCamelCase(name: string): string {
  const pascal = toPascalCase(name);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

/**
 * Extract the component name from a file path
 * e.g., "blocks/login-04/components/login-form.tsx" -> "login-form"
 */
export function extractComponentName(filePath: string): string {
  const fileName = filePath.split("/").pop() || "";
  return fileName.replace(/\.(tsx?|jsx?)$/, "");
}

/**
 * Check if a URL is valid
 */
export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Determine the type of registry URL
 */
export type RegistryUrlType = "single-item" | "full-registry" | "base-url";

export function getRegistryUrlType(url: string): RegistryUrlType {
  if (url.endsWith(".json")) {
    // Check if it looks like a full registry (registry.json) or single item
    if (url.includes("registry.json")) {
      return "full-registry";
    }
    return "single-item";
  }
  return "base-url";
}
