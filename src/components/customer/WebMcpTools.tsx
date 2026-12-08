"use client";

import { useEffect } from "react";
import { DEARR_MCP_TOOLS } from "@/lib/mcp-tools";

async function callServerMcpTool(name: string, args: Record<string, unknown>) {
  const response = await fetch("/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: Date.now(),
      method: "tools/call",
      params: { name, arguments: args || {} },
    }),
  });

  if (!response.ok) {
    throw new Error(`Dearr MCP endpoint returned HTTP ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.error) {
    throw new Error(payload.error.message || "Tool execution failed");
  }
  return payload.result;
}

export default function WebMcpTools() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (typeof window.__dearrSyncWebMcp === "function") {
      window.__dearrSyncWebMcp();
      return;
    }

    const state = (window.__dearrWebMcpState = window.__dearrWebMcpState || {
      navDone: false,
      docDone: false,
    });

    const registerInto = (ctx: { registerTool?: (...args: any[]) => void } | undefined) => {
      if (!ctx || typeof ctx.registerTool !== "function") return false;
      let registered = false;
      for (const tool of DEARR_MCP_TOOLS) {
        try {
          ctx.registerTool({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: tool.annotations,
            execute: async (args: Record<string, unknown>) => callServerMcpTool(tool.name, args),
          });
          registered = true;
        } catch {
          // Ignore duplicate tool registration across navigations
        }
      }
      return registered;
    };

    if (!state.navDone && typeof navigator !== "undefined" && navigator.modelContext) {
      if (registerInto(navigator.modelContext)) state.navDone = true;
    }
    if (!state.docDone && typeof document !== "undefined" && document.modelContext) {
      if (registerInto(document.modelContext)) state.docDone = true;
    }
  }, []);

  return null;
}
