"use client";

/**
 * Split Pane Layout
 *
 * Resizable split layout for code + preview side-by-side
 * Uses react-resizable-panels for smooth resizing
 */

import { Panel, Group, Separator } from "react-resizable-panels";
import { ReactNode } from "react";

type SplitPaneLayoutProps = {
  left: ReactNode;
  right: ReactNode;
};

export function SplitPaneLayout({ left, right }: SplitPaneLayoutProps) {
  return (
    <Group orientation="horizontal" className="flex-1">
      <Panel defaultSize={50} minSize={30} className="flex flex-col">
        <div className="h-full overflow-auto">{left}</div>
      </Panel>

      <Separator className="w-2 bg-border hover:bg-primary/20 transition-colors cursor-col-resize flex items-center justify-center group">
        <div className="w-1 h-8 rounded-full bg-border group-hover:bg-primary/40 transition-colors" />
      </Separator>

      <Panel defaultSize={50} minSize={30} className="flex flex-col">
        <div className="h-full overflow-auto bg-muted/30 p-8">{right}</div>
      </Panel>
    </Group>
  );
}
