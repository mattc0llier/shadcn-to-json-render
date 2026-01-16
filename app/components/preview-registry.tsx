"use client";

/**
 * Preview Component Registry
 *
 * Defines React components for rendering json-render tree elements
 * in the preview panel
 */

import type { ComponentRenderProps } from "@json-render/react";

export const previewRegistry = {
  Card: ({ element, children }: ComponentRenderProps) => {
    const { title, subtitle } = element.props as {
      title?: string;
      subtitle?: string;
    };

    return (
      <div className="border border-border rounded-lg p-4 mb-4 bg-background">
        {title && <h3 className="text-lg font-semibold mb-1">{title}</h3>}
        {subtitle && (
          <p className="text-sm text-muted-foreground mb-3">{subtitle}</p>
        )}
        <div className="space-y-3">{children}</div>
      </div>
    );
  },

  Input: ({ element }: ComponentRenderProps) => {
    const { label, type, placeholder, id } = element.props as {
      label?: string;
      type?: string;
      placeholder?: string;
      id?: string;
    };

    return (
      <div className="mb-3">
        {label && (
          <label
            htmlFor={id}
            className="block text-sm font-medium mb-1.5 text-foreground"
          >
            {label}
          </label>
        )}
        <input
          id={id}
          type={type || "text"}
          placeholder={placeholder}
          className="w-full border border-border rounded px-3 py-2 text-sm bg-background text-foreground"
          readOnly
          defaultValue=""
        />
      </div>
    );
  },

  Button: ({ element, onAction }: ComponentRenderProps) => {
    const { label, variant, action } = element.props as {
      label?: string;
      variant?: string;
      action?: string;
    };

    const isPrimary = variant === "primary";

    return (
      <button
        className={`px-4 py-2 rounded font-medium text-sm transition-opacity ${
          isPrimary
            ? "bg-primary text-primary-foreground"
            : "bg-accent text-foreground border border-border"
        }`}
        onClick={() =>
          onAction?.({
            name: (action as string) || "click",
          })
        }
        type="button"
      >
        {label || "Button"}
      </button>
    );
  },

  Form: ({ children }: ComponentRenderProps) => (
    <form className="space-y-3" onSubmit={(e) => e.preventDefault()}>
      {children}
    </form>
  ),

  Container: ({ children }: ComponentRenderProps) => (
    <div className="space-y-4">{children}</div>
  ),

  Text: ({ element }: ComponentRenderProps) => {
    const { content, variant } = element.props as {
      content?: string;
      variant?: "title" | "body" | "caption";
    };

    if (variant === "title") {
      return <h4 className="text-base font-semibold">{content}</h4>;
    }

    if (variant === "caption") {
      return <p className="text-xs text-muted-foreground">{content}</p>;
    }

    return <p className="text-sm">{content}</p>;
  },
};

export type PreviewRegistry = typeof previewRegistry;
