/**
 * json-render Tree Generator
 *
 * Converts component analysis results into json-render tree format
 * for preview rendering in the Renderer component
 */

import type { AnalysisResult } from "./component-analyzer";
import { toPascalCase } from "./utils";

export type JsonRenderElement = {
  key: string;
  type: string;
  props: Record<string, unknown>;
  children?: string[];
};

/**
 * Generate a json-render tree structure from component analysis
 */
export function generateJsonRenderTree(
  itemName: string,
  analysis: AnalysisResult
): JsonRenderElement[] {
  const elements: JsonRenderElement[] = [];
  const childKeys: string[] = [];

  // If no interactive elements, show a simple card with description
  if (
    analysis.inputs.length === 0 &&
    analysis.buttons.length === 0 &&
    analysis.forms.length === 0
  ) {
    const description = getComponentDescription(itemName);
    return [
      {
        key: `${itemName}-root`,
        type: "Card",
        props: {
          title: toPascalCase(itemName),
          subtitle: description,
        },
        children: [`${itemName}-info`],
      },
      {
        key: `${itemName}-info`,
        type: "Text",
        props: {
          content: "This is a UI primitive component without form inputs. It can be used as a building block in your json-render applications.",
          variant: "body",
        },
      },
    ];
  }

  // Generate input elements
  for (const input of analysis.inputs) {
    const inputKey = `${itemName}-input-${input.id}`;
    childKeys.push(inputKey);

    elements.push({
      key: inputKey,
      type: "Input",
      props: {
        label: input.id
          .replace(/-/g, " ")
          .replace(/([A-Z])/g, " $1")
          .trim()
          .replace(/^\w/, (c) => c.toUpperCase()),
        type: input.type,
        placeholder: `Enter ${input.id}`,
        id: input.id,
      },
    });
  }

  // Generate button elements
  for (let i = 0; i < analysis.buttons.length; i++) {
    const button = analysis.buttons[i];
    const buttonKey = `${itemName}-button-${i}`;
    childKeys.push(buttonKey);

    elements.push({
      key: buttonKey,
      type: "Button",
      props: {
        label: button.label,
        variant: button.type === "submit" ? "primary" : "secondary",
        action: button.type,
        provider: button.provider,
      },
    });
  }

  // Create root container with all children
  const rootElement: JsonRenderElement = {
    key: `${itemName}-root`,
    type: "Card",
    props: {
      title: toPascalCase(itemName),
      subtitle: generateSubtitle(analysis),
    },
    children: childKeys,
  };

  // Return root first, then all child elements
  return [rootElement, ...elements];
}

/**
 * Get a friendly description for common UI components
 */
function getComponentDescription(componentName: string): string {
  const descriptions: Record<string, string> = {
    accordion: "Collapsible content sections",
    alert: "Notification or message display",
    badge: "Status indicator or label",
    button: "Interactive button component",
    card: "Container with content grouping",
    checkbox: "Selection input control",
    command: "Command menu interface",
    dialog: "Modal dialog window",
    dropdown: "Dropdown menu component",
    input: "Text input field",
    label: "Form field label",
    select: "Selection dropdown",
    switch: "Toggle switch control",
    textarea: "Multi-line text input",
    tooltip: "Contextual help popup",
  };

  const lowerName = componentName.toLowerCase();
  for (const [key, desc] of Object.entries(descriptions)) {
    if (lowerName.includes(key)) {
      return desc;
    }
  }

  return "UI component";
}

/**
 * Generate a subtitle describing the component
 */
function generateSubtitle(analysis: AnalysisResult): string {
  const parts: string[] = [];

  if (analysis.inputs.length > 0) {
    parts.push(`${analysis.inputs.length} input${analysis.inputs.length > 1 ? "s" : ""}`);
  }

  if (analysis.forms.length > 0) {
    parts.push(`${analysis.forms.length} form${analysis.forms.length > 1 ? "s" : ""}`);
  }

  if (analysis.buttons.length > 0) {
    parts.push(`${analysis.buttons.length} button${analysis.buttons.length > 1 ? "s" : ""}`);
  }

  return parts.join(", ");
}

/**
 * Batch multiple components into a single container tree
 */
export function batchComponentsToTree(
  components: Array<{ name: string; elements: JsonRenderElement[] }>
): { root: string; elements: Record<string, JsonRenderElement> } {
  const elementMap: Record<string, JsonRenderElement> = {};
  const rootChildren: string[] = [];

  for (const component of components) {
    // Add all elements to the map
    for (const element of component.elements) {
      elementMap[element.key] = element;
    }

    // Find the root element (first one, should be the Card container)
    if (component.elements.length > 0) {
      rootChildren.push(component.elements[0].key);
    }
  }

  // Create preview container that holds all components
  elementMap["preview-container"] = {
    key: "preview-container",
    type: "Container",
    props: {},
    children: rootChildren,
  };

  return {
    root: "preview-container",
    elements: elementMap,
  };
}
