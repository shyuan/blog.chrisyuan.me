import { render } from "pele";
import type { RenderOptions } from "pele";
import { visit } from "unist-util-visit";
import type { Root, Code, Html } from "mdast";

export interface RemarkMermaidOptions {
  /** Font family for diagram text. Default: "Fira Code" */
  font?: string;
  /** CSS class for the wrapper div. Default: "mermaid-diagram" */
  className?: string;
}

export default function remarkMermaid(options: RemarkMermaidOptions = {}) {
  const { font = "Fira Code", className = "mermaid-diagram" } = options;

  return (tree: Root) => {
    // 同頁多張圖的 SVG id 不可重複，以序號區分
    let counter = 0;
    const replacements: {
      index: number;
      parent: Root["children"];
      node: Html;
    }[] = [];

    visit(tree, "code", (node: Code, index, parent) => {
      if (node.lang !== "mermaid" || index == null || !parent) return;

      const renderOptions: RenderOptions = {
        fontFamily: font,
        idPrefix: `mermaid-${counter++}`,
      };

      let html: string;
      try {
        const { svg } = render(node.value, renderOptions);
        html = `<div class="${className}">${svg}</div>`;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unknown render error";
        html =
          `<div class="${className} ${className}--error">` +
          `<div class="${className}__notice">Mermaid render error: ${escapeHtml(message)}</div>` +
          `<pre><code>${escapeHtml(node.value)}</code></pre>` +
          `</div>`;
      }

      replacements.push({
        index,
        parent: parent.children as Root["children"],
        node: { type: "html", value: html },
      });
    });

    // Reverse to preserve indices when splicing
    for (const { index, parent, node } of replacements.reverse()) {
      parent.splice(index, 1, node);
    }
  };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
