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
    const modelContext = typeof navigator !== "undefined" ? navigator.modelContext : undefined;
    if (!modelContext || typeof modelContext.registerTool !== "function") {
      return;
    }

    const registeredNames: string[] = [];

    for (const tool of DEARR_MCP_TOOLS) {
      try {
        modelContext.registerTool({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: tool.annotations,
          execute: async (args: Record<string, unknown>) => callServerMcpTool(tool.name, args),
        });
        registeredNames.push(tool.name);
      } catch {
        // Ignore duplicate tool registration across Fast Refresh / navigations
      }
    }

    return () => {
      if (typeof modelContext.unregisterTool === "function") {
        for (const name of registeredNames) {
          try {
            modelContext.unregisterTool(name);
          } catch {
            // Ignore cleanup errors
          }
        }
      }
    };
  }, []);

  return null;
}
