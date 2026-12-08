import "react";

export interface WebMcpToolConfig<TArgs = Record<string, unknown>> {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations?: {
    readOnlyHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  };
  execute: (args: TArgs, client?: unknown) => Promise<unknown> | unknown;
}

export interface WebMcpModelContext {
  registerTool: <TArgs = Record<string, unknown>>(tool: WebMcpToolConfig<TArgs>) => void;
  unregisterTool?: (name: string) => void;
  provideContext?: (context: { tools: WebMcpToolConfig[] }) => void;
}

declare global {
  interface Navigator {
    modelContext?: WebMcpModelContext;
  }

  interface Document {
    modelContext?: WebMcpModelContext;
  }

  interface Window {
    __dearrSyncWebMcp?: () => void;
    __dearrWebMcpState?: {
      navDone: boolean;
      docDone: boolean;
    };
  }
}

declare module "react" {
  interface FormHTMLAttributes<T> {
    toolname?: string;
    tooldescription?: string;
    toolautosubmit?: boolean | string;
  }

  interface InputHTMLAttributes<T> {
    toolparamtitle?: string;
    toolparamdescription?: string;
  }
}
