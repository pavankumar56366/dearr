import { NextRequest, NextResponse } from "next/server";
import {
  DEARR_MCP_SERVER_NAME,
  DEARR_MCP_SERVER_VERSION,
  DEARR_MCP_TOOLS,
} from "@/lib/mcp-tools";
import { resolveRequestOrigin } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = resolveRequestOrigin(request.headers, request.nextUrl.origin);
  const endpoint = `${origin}/api/mcp`;

  const card = {
    $schema: "https://modelcontextprotocol.io/schemas/server-card/v1.json",
    name: DEARR_MCP_SERVER_NAME,
    version: DEARR_MCP_SERVER_VERSION,
    title: "Dearr Storefront Catalog MCP Server",
    description:
      "Read-only MCP server for Dearr (dearr.in) enabling AI agents to search 3D printed products, list categories, inspect live INR pricing & availability, verify Indian pincode serviceability, and retrieve store information.",
    endpoint,
    serverInfo: {
      name: DEARR_MCP_SERVER_NAME,
      version: DEARR_MCP_SERVER_VERSION,
      title: "Dearr Storefront Catalog MCP Server",
    },
    transport: {
      type: "streamable-http",
      endpoint,
    },
    authentication: {
      type: "none",
      required: false,
    },
    capabilities: {
      tools: {
        listChanged: false,
      },
      resources: false,
      prompts: false,
    },
    tools: DEARR_MCP_TOOLS,
    documentationUrl: `${origin}/llms.txt`,
  };

  return NextResponse.json(card, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
