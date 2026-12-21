import { NextRequest, NextResponse } from "next/server";
import {
  DEARR_MCP_SERVER_NAME,
  DEARR_MCP_SERVER_VERSION,
  DEARR_MCP_TOOLS,
} from "@/lib/mcp-tools";
import {
  getAgentCatalogSnapshot,
  getAgentProductBySlug,
  getSafeStoreSettings,
} from "@/lib/server/agent-catalog";
import { getShippingQuote } from "@/lib/server/shipping-quote";
import { checkRateLimit } from "@/lib/server/settings";
import { getClientIp, logSecurityEvent } from "@/lib/server/security-log";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

const MCP_CATALOG_CACHE_TTL_MS = 60 * 1000;
let mcpCatalogCache: { expiresAt: number; data: Awaited<ReturnType<typeof getAgentCatalogSnapshot>> } | null = null;

async function getCachedMcpCatalog() {
  const now = Date.now();
  if (mcpCatalogCache && now < mcpCatalogCache.expiresAt) {
    return mcpCatalogCache.data;
  }
  const data = await getAgentCatalogSnapshot(250);
  mcpCatalogCache = { expiresAt: now + MCP_CATALOG_CACHE_TTL_MS, data };
  return data;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function jsonRpcSuccess(id: string | number | null, result: unknown) {
  return NextResponse.json(
    { jsonrpc: "2.0", id, result },
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}

function jsonRpcError(id: string | number | null, code: number, message: string, status = 200) {
  return NextResponse.json(
    { jsonrpc: "2.0", id, error: { code, message } },
    {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function GET(request: NextRequest) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(`mcp_get:${clientIp}`, 60, 60);
  if (!rl.allowed) {
    logSecurityEvent({ event: "mcp_rate_limited", route: "/api/mcp", ip: clientIp, statusCode: 429 });
    return NextResponse.json(
      { ok: false, error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  const origin = getSiteUrl();
  return NextResponse.json(
    {
      name: DEARR_MCP_SERVER_NAME,
      version: DEARR_MCP_SERVER_VERSION,
      protocolVersion: "2025-06-18",
      transport: "streamable-http",
      endpoint: `${origin}/api/mcp`,
      serverCard: `${origin}/.well-known/mcp/server-card.json`,
      capabilities: {
        tools: { listChanged: false },
      },
      tools: DEARR_MCP_TOOLS,
    },
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}

async function executeMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  origin: string
): Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }> {
  switch (toolName) {
    case "search_products": {
      const query = String(args.query || "").trim().slice(0, 120).toLowerCase();
      const category = String(args.category || "").trim().slice(0, 80).toLowerCase();
      const rawLimit = Number(args.limit ?? 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(25, Math.max(1, Math.trunc(rawLimit))) : 10;

      const snapshot = await getCachedMcpCatalog();
      const filtered = snapshot.products
        .filter((p) => {
          const matchesQuery =
            !query ||
            p.name.toLowerCase().includes(query) ||
            p.description.toLowerCase().includes(query) ||
            p.categoryName.toLowerCase().includes(query);
          const matchesCategory =
            !category ||
            p.categorySlug.toLowerCase() === category ||
            p.categoryName.toLowerCase().includes(category);
          return matchesQuery && matchesCategory;
        })
        .slice(0, limit)
        .map((p) => ({
          name: p.name,
          slug: p.slug,
          priceInr: p.price,
          compareAtPriceInr: p.compareAtPrice,
          currency: "INR",
          category: p.categoryName,
          inStock: p.inStock,
          url: `${origin}/product/${encodeURIComponent(p.slug)}`,
        }));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ count: filtered.length, products: filtered }, null, 2),
          },
        ],
      };
    }

    case "list_categories": {
      const snapshot = await getCachedMcpCatalog();
      const categories = snapshot.categories.map((c) => ({
        name: c.name,
        slug: c.slug,
        description: c.description,
        productCount: c.productCount,
        url: `${origin}/shop?category=${encodeURIComponent(c.slug)}`,
      }));
      return {
        content: [{ type: "text", text: JSON.stringify({ categories }, null, 2) }],
      };
    }

    case "get_product_details": {
      const slug = String(args.slug || "").trim().slice(0, 120);
      if (!slug) {
        return {
          isError: true,
          content: [{ type: "text", text: "Missing required argument: slug" }],
        };
      }
      const product = await getAgentProductBySlug(slug);
      if (!product) {
        return {
          isError: true,
          content: [{ type: "text", text: `Product not found for slug: ${slug}` }],
        };
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                name: product.name,
                slug: product.slug,
                description: product.description,
                priceInr: product.price,
                compareAtPriceInr: product.compareAtPrice,
                currency: "INR",
                category: product.categoryName,
                inStock: product.inStock,
                url: `${origin}/product/${encodeURIComponent(product.slug)}`,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case "check_pincode_serviceability": {
      const pincode = String(args.pincode || "").trim().replace(/\D/g, "");
      if (!/^[1-9][0-9]{5}$/.test(pincode)) {
        return {
          isError: true,
          content: [{ type: "text", text: "Invalid Indian PIN code. Expected 6 digits starting with 1-9." }],
        };
      }
      const paymentMethod = String(args.paymentMethod || "prepaid").toLowerCase() === "cod" ? "cod" : "prepaid";
      const subtotalInr =
        typeof args.subtotalInr === "number" &&
        Number.isFinite(args.subtotalInr) &&
        args.subtotalInr >= 0 &&
        args.subtotalInr <= 10_000_000
          ? args.subtotalInr
          : 599;

      const quote = await getShippingQuote({
        deliveryPincode: pincode,
        subtotal: subtotalInr,
        paymentMethod,
        weightKg: 0.5,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                deliveryPincode: quote.deliveryPincode,
                serviceable: quote.serviceable,
                serviceabilityStatus: quote.serviceabilityStatus ?? (quote.serviceable ? "serviceable" : "unserviceable"),
                paymentMethod: quote.paymentMethod,
                isCodEligible: quote.isCodEligible,
                ineligibilityReason: quote.ineligibilityReason || null,
                estimatedDeliveryDays: quote.estimatedDeliveryDays ?? null,
                estimatedDeliveryText: quote.estimatedDeliveryText || null,
                courierName: quote.courierName || null,
                shippingFeeInr: quote.finalCustomerShippingFee,
                freeShippingThresholdInr: quote.breakdown.freeShippingThreshold,
                isFreeShippingEligible: quote.breakdown.isFreeShippingEligible,
              },
              null,
              2
            ),
          },
        ],
      };
    }

    case "get_store_info": {
      const settings = await getSafeStoreSettings();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                storeName: settings.storeName,
                tagline: settings.tagline,
                currency: "INR",
                supportEmail: settings.supportEmail,
                supportPhone: settings.supportPhone,
                address: {
                  street: settings.businessAddress,
                  city: settings.city,
                  state: settings.state,
                  postalCode: settings.postalCode,
                  country: "IN",
                },
                freeShippingThresholdInr: settings.freeShippingThreshold,
                codEnabled: settings.codEnabled,
                codMaxOrderValueInr: settings.codMaxOrderValue,
                urls: {
                  home: `${origin}/`,
                  shop: `${origin}/shop`,
                  about: `${origin}/about`,
                  howItWorks: `${origin}/how-it-works`,
                  contact: `${origin}/contact`,
                  privacy: `${origin}/privacy`,
                  terms: `${origin}/terms`,
                  llmsTxt: `${origin}/llms.txt`,
                },
              },
              null,
              2
            ),
          },
        ],
      };
    }

    default:
      return {
        isError: true,
        content: [{ type: "text", text: `Unknown tool: ${toolName}` }],
      };
  }
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimit(`mcp_post:${clientIp}`, 30, 60);
  if (!rl.allowed) {
    logSecurityEvent({ event: "mcp_rate_limited", route: "/api/mcp", ip: clientIp, statusCode: 429 });
    return jsonRpcError(null, -32000, "Too many requests. Please try again shortly.", 429);
  }
  const origin = getSiteUrl();
  let body: JsonRpcRequest;

  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "Parse error: expected valid JSON-RPC 2.0 body", 400);
  }

  const id = body.id !== undefined ? body.id : null;
  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(id, -32600, "Invalid Request", 400);
  }

  switch (body.method) {
    case "initialize":
      return jsonRpcSuccess(id, {
        protocolVersion: "2025-06-18",
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: DEARR_MCP_SERVER_NAME,
          version: DEARR_MCP_SERVER_VERSION,
        },
      });

    case "notifications/initialized":
      if (body.id === undefined) {
        return new NextResponse(null, { status: 202 });
      }
      return jsonRpcSuccess(id, {});

    case "ping":
      return jsonRpcSuccess(id, {});

    case "tools/list":
      return jsonRpcSuccess(id, { tools: DEARR_MCP_TOOLS });

    case "tools/call": {
      const toolName = typeof body.params?.name === "string" ? body.params.name : "";
      const args =
        body.params?.arguments && typeof body.params.arguments === "object"
          ? (body.params.arguments as Record<string, unknown>)
          : {};
      if (!toolName) {
        return jsonRpcError(id, -32602, "Invalid params: missing tool name");
      }
      try {
        const result = await executeMcpTool(toolName, args, origin);
        return jsonRpcSuccess(id, result);
      } catch (err: unknown) {
        logSecurityEvent({
          event: "mcp_tool_error",
          severity: "error",
          route: "/api/mcp",
          ip: clientIp,
          reason: err instanceof Error ? err.message : "Tool execution failed",
          metadata: { toolName },
        });
        return jsonRpcSuccess(id, {
          isError: true,
          content: [{ type: "text", text: "Tool execution failed. Please try again later." }],
        });
      }
    }

    default:
      return jsonRpcError(id, -32601, `Method not found: ${body.method}`);
  }
}
