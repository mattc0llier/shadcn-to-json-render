/**
 * json-render Generator
 *
 * Generates json-render artifacts from analyzed shadcn components:
 * - Catalog: Component type definitions with Zod schemas
 * - Registry: React renderer mappings
 * - Bound Component: Patched component with data bindings
 */

import { toPascalCase, toCamelCase } from "./utils";
import type { AnalysisResult } from "./component-analyzer";

export type GeneratedFile = {
  name: string;
  content: string;
};

/**
 * Generate the catalog file content
 */
export function generateCatalog(
  itemName: string,
  analysis: AnalysisResult
): string {
  const pascalName = toPascalCase(itemName);

  // Build props schema based on analysis
  const propEntries: string[] = [];

  // Add path props for each input
  for (const input of analysis.inputs) {
    const camelId = toCamelCase(input.id);
    propEntries.push(
      `    ${camelId}Path: z.string().describe("JSON path for ${input.id} binding"),`
    );
  }

  // Add action props
  if (analysis.forms.length > 0) {
    propEntries.push(
      `    submitAction: z.string().describe("Action name for form submission"),`
    );
  }

  // Add OAuth action if we detected OAuth buttons
  const oauthButtons = analysis.buttons.filter((b) => b.type === "oauth");
  if (oauthButtons.length > 0) {
    propEntries.push(
      `    oauthAction: z.string().describe("Action name for OAuth authentication"),`
    );
  }

  // Add navigation action if we have links
  if (analysis.links.length > 0) {
    propEntries.push(
      `    navigateAction: z.string().describe("Action name for navigation"),`
    );
  }

  // Add customizable text props
  propEntries.push(`    title: z.string().optional().describe("Component title"),`);
  propEntries.push(
    `    subtitle: z.string().optional().describe("Component subtitle"),`
  );

  return `// Generated: json-render catalog for ${pascalName}
// This file defines the component schema for AI-safe generation.

import { z } from "zod";

export const ${pascalName}Schema = z.object({
${propEntries.join("\n")}
});

export type ${pascalName}Props = z.infer<typeof ${pascalName}Schema>;

export const catalog = {
  components: {
    ${pascalName}: {
      props: ${pascalName}Schema,
      hasChildren: false,
    },
  },
  actions: {
${analysis.forms.length > 0 ? `    submit: { description: "Submit form data" },\n` : ""}${oauthButtons.length > 0 ? `    oauth: { description: "Authenticate with OAuth provider" },\n` : ""}${analysis.links.length > 0 ? `    navigate: { description: "Navigate to a route" },\n` : ""}  },
};
`;
}

/**
 * Generate the registry file content
 */
export function generateRegistry(
  itemName: string,
  analysis: AnalysisResult,
  boundImportPath: string
): string {
  const pascalName = toPascalCase(itemName);
  const boundName = `${pascalName}Bound`;

  // Build data binding hooks
  const bindingLines: string[] = [];
  const propsMapping: string[] = [];

  for (const input of analysis.inputs) {
    const camelId = toCamelCase(input.id);
    bindingLines.push(
      `    const [${camelId}, set${toPascalCase(input.id)}] = useDataBinding(element.props.${camelId}Path);`
    );
    propsMapping.push(`        ${camelId}={${camelId} ?? ""}`);
    propsMapping.push(`        set${toPascalCase(input.id)}={set${toPascalCase(input.id)}}`);
  }

  // Add action handlers
  if (analysis.forms.length > 0) {
    const submitArgs = analysis.inputs
      .map((i) => `${toCamelCase(i.id)}`)
      .join(", ");
    propsMapping.push(
      `        onSubmit={(args) => onAction?.(element.props.submitAction, args)}`
    );
  }

  const oauthButtons = analysis.buttons.filter((b) => b.type === "oauth");
  if (oauthButtons.length > 0) {
    propsMapping.push(
      `        onOAuth={(provider) => onAction?.(element.props.oauthAction, { provider })}`
    );
  }

  if (analysis.links.length > 0) {
    propsMapping.push(
      `        onNavigate={(href) => onAction?.(element.props.navigateAction, { href })}`
    );
  }

  // Add text props
  propsMapping.push(`        title={element.props.title}`);
  propsMapping.push(`        subtitle={element.props.subtitle}`);

  return `// Generated: json-render registry for ${pascalName}
// This file maps the component type to its React renderer.

import React from "react";
import { ${boundName} } from "${boundImportPath}";

// Note: useDataBinding should be imported from your json-render setup
// import { useDataBinding } from "@json-render/react";
// For now, we provide a placeholder type
type UseDataBinding = <T>(path: string) => [T | undefined, (value: T) => void];
declare const useDataBinding: UseDataBinding;

type RegistryElement = {
  type: string;
  props: Record<string, unknown>;
};

type RegistryComponentProps = {
  element: RegistryElement;
  onAction?: (action: string, params?: Record<string, unknown>) => void;
  children?: React.ReactNode;
};

export const registry = {
  ${pascalName}: ({ element, onAction }: RegistryComponentProps) => {
${bindingLines.join("\n")}

    return (
      <${boundName}
${propsMapping.join("\n")}
      />
    );
  },
};
`;
}

/**
 * Generate the bound component file content
 */
export function generateBoundComponent(
  itemName: string,
  originalTsx: string,
  analysis: AnalysisResult
): string {
  const pascalName = toPascalCase(itemName);
  const boundName = `${pascalName}Bound`;
  const originalName = analysis.exportedFunctionName || "Component";

  let output = originalTsx;

  // Build the props type
  const propsEntries: string[] = [];

  // Input bindings
  for (const input of analysis.inputs) {
    const camelId = toCamelCase(input.id);
    propsEntries.push(`  ${camelId}: string;`);
    propsEntries.push(`  set${toPascalCase(input.id)}: (value: string) => void;`);
  }

  // Actions
  if (analysis.forms.length > 0) {
    const inputTypes = analysis.inputs
      .map((i) => `${toCamelCase(i.id)}: string`)
      .join("; ");
    propsEntries.push(`  onSubmit: (args: { ${inputTypes} }) => void;`);
  }

  const oauthButtons = analysis.buttons.filter((b) => b.type === "oauth");
  if (oauthButtons.length > 0) {
    const providers = oauthButtons
      .map((b) => `"${b.provider}"`)
      .join(" | ");
    propsEntries.push(`  onOAuth: (provider: ${providers}) => void;`);
  }

  if (analysis.links.length > 0) {
    propsEntries.push(`  onNavigate: (href: string) => void;`);
  }

  // Text customization
  propsEntries.push(`  title?: string;`);
  propsEntries.push(`  subtitle?: string;`);

  const propsType = `export type ${boundName}Props = React.ComponentProps<"div"> & {
${propsEntries.join("\n")}
};`;

  // Build the new function signature
  const propsDestructure: string[] = ["className"];

  for (const input of analysis.inputs) {
    const camelId = toCamelCase(input.id);
    propsDestructure.push(camelId);
    propsDestructure.push(`set${toPascalCase(input.id)}`);
  }

  if (analysis.forms.length > 0) {
    propsDestructure.push("onSubmit");
  }
  if (oauthButtons.length > 0) {
    propsDestructure.push("onOAuth");
  }
  if (analysis.links.length > 0) {
    propsDestructure.push("onNavigate");
  }
  propsDestructure.push('title = "Welcome"');
  propsDestructure.push('subtitle = ""');

  // Replace the export function signature
  const exportFunctionRegex = new RegExp(
    `export\\s+function\\s+${originalName}\\s*\\(\\s*\\{[^}]*\\}\\s*:\\s*[^)]+\\)\\s*\\{`,
    "m"
  );

  const newSignature = `${propsType}

export function ${boundName}({
  ${propsDestructure.join(",\n  ")},
  ...props
}: ${boundName}Props) {`;

  output = output.replace(exportFunctionRegex, newSignature);

  // If the regex didn't match, try a simpler replacement
  if (!output.includes(`export function ${boundName}`)) {
    output = output.replace(
      new RegExp(`export\\s+function\\s+${originalName}`),
      `${propsType}\n\nexport function ${boundName}`
    );
  }

  // Patch inputs with value/onChange
  for (const input of analysis.inputs) {
    const camelId = toCamelCase(input.id);
    const setterName = `set${toPascalCase(input.id)}`;

    // Add value and onChange to Input elements with this id
    const inputRegex = new RegExp(
      `(<Input\\s+[^>]*id=["']${input.id}["'][^>]*)(\\/?>)`,
      "g"
    );
    output = output.replace(
      inputRegex,
      `$1 value={${camelId}} onChange={(e) => ${setterName}(e.target.value)} $2`
    );
  }

  // Patch form with onSubmit handler
  if (analysis.forms.length > 0) {
    const submitArgs = analysis.inputs
      .map((i) => `${toCamelCase(i.id)}`)
      .join(", ");
    const argsObject = analysis.inputs
      .map((i) => toCamelCase(i.id))
      .join(", ");

    output = output.replace(
      /<form\s+([^>]*)>/,
      `<form $1 onSubmit={(e) => { e.preventDefault(); onSubmit({ ${argsObject} }); }}>`
    );
  }

  // Patch OAuth buttons
  for (const button of oauthButtons) {
    if (button.provider) {
      const pattern = new RegExp(
        `(<Button[^>]*>)([^<]*${button.provider}[^<]*)(</Button>)`,
        "gi"
      );
      output = output.replace(
        pattern,
        `<Button type="button" onClick={() => onOAuth("${button.provider}")}>$2$3`
      );
    }
  }

  // Add header comment
  output = `// Generated: Bound component for ${pascalName}
// This component has data bindings and action handlers injected.
// Original component: ${originalName}

${output}`;

  return output;
}

/**
 * Generate all files for a registry item
 */
export function generateAllFiles(
  itemName: string,
  componentTsx: string,
  analysis: AnalysisResult
): GeneratedFile[] {
  const files: GeneratedFile[] = [];

  // 1. Catalog
  files.push({
    name: `${itemName}.catalog.ts`,
    content: generateCatalog(itemName, analysis),
  });

  // 2. Bound component
  const boundContent = generateBoundComponent(itemName, componentTsx, analysis);
  files.push({
    name: `${itemName}.bound.tsx`,
    content: boundContent,
  });

  // 3. Registry (import path relative to where these files will live)
  files.push({
    name: `${itemName}.registry.tsx`,
    content: generateRegistry(itemName, analysis, `./${itemName}.bound`),
  });

  return files;
}
