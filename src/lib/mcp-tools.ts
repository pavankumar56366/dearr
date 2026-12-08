export interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations?: {
    readOnlyHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

export const DEARR_MCP_SERVER_NAME = "dearr-storefront-mcp";
export const DEARR_MCP_SERVER_VERSION = "1.0.0";

export const DEARR_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: "search_products",
    title: "Search Dearr 3D Printed Products",
    description:
      "Search Dearr's live catalog of 3D printed products by keyword or category slug and inspect prices in INR, stock status, and product URLs.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Keyword to search in product titles and descriptions (e.g. 'dragon', 'idol', 'lamp', 'keychain').",
        },
        category: {
          type: "string",
          description: "Optional category slug (e.g. 'articulated-toys', 'spiritual-idols', 'night-lamp', 'keychains').",
        },
        limit: {
          type: "integer",
          description: "Maximum number of products to return (1-25, default 10).",
        },
      },
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "list_categories",
    title: "List Product Categories",
    description: "List all active 3D printed product categories available on Dearr with slugs and catalog counts.",
    inputSchema: {
      type: "object",
      properties: {},
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_product_details",
    title: "Get Product Details",
    description: "Fetch detailed pricing in INR, availability, category, and product URL for a specific product slug.",
    inputSchema: {
      type: "object",
      properties: {
        slug: {
          type: "string",
          description: "Product URL slug (e.g. 'articulated-crystal-dragon').",
        },
      },
      required: ["slug"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "check_pincode_serviceability",
    title: "Check Delivery Pincode Serviceability",
    description:
      "Check shipping serviceability, Cash on Delivery (COD) eligibility, estimated delivery timeline, and customer shipping quote in INR for a 6-digit Indian PIN code.",
    inputSchema: {
      type: "object",
      properties: {
        pincode: {
          type: "string",
          description: "6-digit Indian PIN code (e.g. '400001').",
        },
        paymentMethod: {
          type: "string",
          enum: ["prepaid", "cod"],
          description: "Payment mode to quote ('prepaid' or 'cod', default 'prepaid').",
        },
        subtotalInr: {
          type: "number",
          description: "Estimated order subtotal in INR (default 599).",
        },
      },
      required: ["pincode"],
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "get_store_info",
    title: "Get Dearr Store Information",
    description:
      "Get official Dearr contact details, studio address, shipping thresholds, COD policy, and key storefront page URLs.",
    inputSchema: {
      type: "object",
      properties: {},
    },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  },
];

export function getWebMcpBootstrapScript(): string {
  const serializedTools = JSON.stringify(DEARR_MCP_TOOLS).replace(/</g, "\\u003c");
  return `(function(){
  var tools=${serializedTools};
  function callMcp(name,args){
    return fetch("/api/mcp",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({jsonrpc:"2.0",id:Date.now(),method:"tools/call",params:{name:name,arguments:args||{}}})
    }).then(function(res){
      if(!res.ok)throw new Error("Dearr MCP endpoint returned HTTP "+res.status);
      return res.json();
    }).then(function(payload){
      if(payload&&payload.error)throw new Error(payload.error.message||"Tool execution failed");
      return payload?payload.result:null;
    });
  }
  function registerInto(ctx){
    if(!ctx||typeof ctx.registerTool!=="function")return false;
    var ok=false;
    for(var i=0;i<tools.length;i++){
      (function(t){
        try{
          ctx.registerTool({
            name:t.name,
            description:t.description,
            inputSchema:t.inputSchema,
            annotations:t.annotations,
            execute:function(args){return callMcp(t.name,args);}
          });
          ok=true;
        }catch(e){}
      })(tools[i]);
    }
    return ok;
  }
  function sync(){
    try{
      var s=window.__dearrWebMcpState||(window.__dearrWebMcpState={navDone:false,docDone:false});
      if(!s.navDone&&typeof navigator!=="undefined"&&navigator.modelContext){
        if(registerInto(navigator.modelContext))s.navDone=true;
      }
      if(!s.docDone&&typeof document!=="undefined"&&document.modelContext){
        if(registerInto(document.modelContext))s.docDone=true;
      }
    }catch(e){}
  }
  if(typeof window!=="undefined"){
    window.__dearrSyncWebMcp=sync;
    sync();
    if(typeof document!=="undefined"&&document.readyState==="loading"){
      document.addEventListener("DOMContentLoaded",sync,{once:true});
    }
    window.addEventListener("load",sync,{once:true});
  }
})();`;
}
