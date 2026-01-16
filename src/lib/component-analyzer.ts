/**
 * Component Analyzer
 *
 * Analyzes TSX content to detect bindable patterns:
 * - Input fields -> value/onChange bindings
 * - Forms -> onSubmit actions
 * - Buttons -> click actions
 * - Links -> navigation actions
 */

export type InputBinding = {
  id: string;
  type: "text" | "email" | "password" | "number" | "tel" | "url" | "search";
  label?: string;
};

export type FormAction = {
  id: string;
  inputs: string[]; // IDs of inputs in this form
};

export type ButtonAction = {
  id: string;
  label: string;
  type: "submit" | "button" | "oauth" | "navigation";
  provider?: string; // For OAuth buttons
  href?: string; // For navigation buttons
};

export type LinkAction = {
  href: string;
  label: string;
};

export type AnalysisResult = {
  inputs: InputBinding[];
  forms: FormAction[];
  buttons: ButtonAction[];
  links: LinkAction[];
  componentName: string | null;
  exportedFunctionName: string | null;
};

/**
 * Extract input bindings from TSX content
 */
function extractInputBindings(tsx: string): InputBinding[] {
  const inputs: InputBinding[] = [];

  // Match <Input id="X" type="Y" /> patterns
  const inputRegex =
    /<Input\s+([^>]*?)(?:\/>|>[\s\S]*?<\/Input>)/gi;
  let match;

  while ((match = inputRegex.exec(tsx)) !== null) {
    const attrs = match[1];

    // Extract id
    const idMatch = attrs.match(/id=["']([^"']+)["']/);
    if (!idMatch) continue;

    const id = idMatch[1];

    // Extract type (default to "text")
    const typeMatch = attrs.match(/type=["']([^"']+)["']/);
    const type = (typeMatch?.[1] || "text") as InputBinding["type"];

    inputs.push({ id, type });
  }

  // Also check for Textarea
  const textareaRegex =
    /<Textarea\s+([^>]*?)(?:\/>|>[\s\S]*?<\/Textarea>)/gi;
  while ((match = textareaRegex.exec(tsx)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/id=["']([^"']+)["']/);
    if (idMatch) {
      inputs.push({ id: idMatch[1], type: "text" });
    }
  }

  // Check for Select
  const selectRegex =
    /<Select\s+([^>]*?)(?:\/>|>[\s\S]*?<\/Select>)/gi;
  while ((match = selectRegex.exec(tsx)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/id=["']([^"']+)["']/);
    if (idMatch) {
      inputs.push({ id: idMatch[1], type: "text" });
    }
  }

  return inputs;
}

/**
 * Extract form actions from TSX content
 */
function extractFormActions(tsx: string, inputs: InputBinding[]): FormAction[] {
  const forms: FormAction[] = [];

  // Check if there's a <form> tag
  const formRegex = /<form\s+([^>]*)>/gi;
  let match;
  let formIndex = 0;

  while ((match = formRegex.exec(tsx)) !== null) {
    forms.push({
      id: `form-${formIndex}`,
      inputs: inputs.map((i) => i.id), // Associate all inputs with this form for simplicity
    });
    formIndex++;
  }

  // If no explicit form but we have inputs, create an implicit form
  if (forms.length === 0 && inputs.length > 0) {
    forms.push({
      id: "form-0",
      inputs: inputs.map((i) => i.id),
    });
  }

  return forms;
}

/**
 * Extract button actions from TSX content
 */
function extractButtonActions(tsx: string): ButtonAction[] {
  const buttons: ButtonAction[] = [];

  // Match <Button ...>Label</Button> patterns
  const buttonRegex =
    /<Button\s*([^>]*)>([^<]*(?:<[^>]*>[^<]*)*)<\/Button>/gi;
  let match;
  let buttonIndex = 0;

  while ((match = buttonRegex.exec(tsx)) !== null) {
    const attrs = match[1];
    const content = match[2].replace(/<[^>]*>/g, "").trim(); // Remove nested tags

    if (!content) continue;

    // Determine button type
    let type: ButtonAction["type"] = "button";
    let provider: string | undefined;

    // Check for type="submit"
    if (attrs.includes('type="submit"') || attrs.includes("type='submit'")) {
      type = "submit";
    }

    // Check for OAuth patterns
    const oauthMatch = content.match(
      /(?:login|sign\s*in|continue)\s+with\s+(apple|google|meta|github|facebook|twitter)/i
    );
    if (oauthMatch) {
      type = "oauth";
      provider = oauthMatch[1].toLowerCase();
    }

    buttons.push({
      id: `button-${buttonIndex}`,
      label: content,
      type,
      provider,
    });
    buttonIndex++;
  }

  return buttons;
}

/**
 * Extract link actions from TSX content
 */
function extractLinkActions(tsx: string): LinkAction[] {
  const links: LinkAction[] = [];

  // Match <a href="...">Label</a> or <Link href="...">Label</Link>
  const linkRegex =
    /<(?:a|Link)\s+[^>]*href=["']([^"']+)["'][^>]*>([^<]*(?:<[^>]*>[^<]*)*)<\/(?:a|Link)>/gi;
  let match;

  while ((match = linkRegex.exec(tsx)) !== null) {
    const href = match[1];
    const label = match[2].replace(/<[^>]*>/g, "").trim();

    if (href && label && !href.startsWith("http")) {
      links.push({ href, label });
    }
  }

  return links;
}

/**
 * Extract the exported function/component name
 */
function extractExportedFunctionName(tsx: string): string | null {
  // Match "export function ComponentName" or "export default function ComponentName"
  const exportMatch = tsx.match(
    /export\s+(?:default\s+)?function\s+([A-Z][a-zA-Z0-9]*)/
  );
  if (exportMatch) {
    return exportMatch[1];
  }

  // Match "export const ComponentName = ..."
  const constMatch = tsx.match(/export\s+const\s+([A-Z][a-zA-Z0-9]*)\s*=/);
  if (constMatch) {
    return constMatch[1];
  }

  return null;
}

/**
 * Analyze a TSX component to detect bindable patterns
 */
export function analyzeComponent(tsx: string): AnalysisResult {
  const inputs = extractInputBindings(tsx);
  const forms = extractFormActions(tsx, inputs);
  const buttons = extractButtonActions(tsx);
  const links = extractLinkActions(tsx);
  const exportedFunctionName = extractExportedFunctionName(tsx);

  return {
    inputs,
    forms,
    buttons,
    links,
    componentName: exportedFunctionName,
    exportedFunctionName,
  };
}
