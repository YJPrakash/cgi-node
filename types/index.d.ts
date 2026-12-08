/// <reference types="node" />

declare namespace cgiNode {
  interface UploadedFile {
    name: string;
    filename: string;
    type: string;
    size: number;
    buffer: Buffer;
    data: string;
    base64: string;
    base64url: string;
  }

  interface CgiHttpRequest {
    env: NodeJS.ProcessEnv;
    method: string;
    httpVersion?: string;
    url: import('url').UrlWithParsedQuery;
    query: Record<string, string | string[]>;
    body: Record<string, any>;
    files: UploadedFile[];
    parts: Array<{ headers: Record<string, string>; data: Buffer }>;
    headers: Record<string, string>;
    server: Record<string, string>;
    hostname: string | null;
    host: string | null;
    protocol: string | null;
    path: string | null;
    pathname: string | null;
    ip: string;
    ips: string[];
    isMultiPart: boolean;
    rawBody: string;
    rawBuffer: Buffer;
    get(name: string): string | undefined;
    read(input?: NodeJS.ReadableStream): Promise<CgiHttpRequest>;
    readPost(onFinished?: () => void): void;
    parsePost(): CgiHttpRequest;
  }

  interface RenderOptions {
    /** Views directory. Default: $CGI_NODE_VIEWS or $DOCUMENT_ROOT/views. */
    root?: string;
    [ejsOption: string]: any;
  }

  interface CgiHttpResponse {
    headerSent: boolean;
    statusCode: number;
    headers: Record<string, string | string[]>;
    status(code: number): this;
    set(name: string, value: string | string[]): this;
    set(headers: Record<string, string | string[]>): this;
    get(name: string): string | string[] | undefined;
    sendHeaders(): this;
    write(chunk?: string | Buffer): this;
    send(body?: string | Buffer | object): this;
    json(body?: any): this;
    redirect(url: string, code?: number): this;
    render(view: string, locals?: Record<string, any>, options?: RenderOptions): Promise<this>;
    end(chunk?: string | Buffer): void;
  }

  interface ViewEngine {
    name?: string;
    extensions: string[];
    render(file: string, locals: Record<string, any>, options: RenderOptions): string | Promise<string>;
  }

  /** Props a React view receives when rendered by the cgi-node handler. */
  type ViewProps<T = Record<string, any>> = T & { request?: CgiHttpRequest };
}

declare class CgiHttpContext {
  constructor(options?: { env?: NodeJS.ProcessEnv; output?: NodeJS.WritableStream });
  request: cgiNode.CgiHttpRequest;
  response: cgiNode.CgiHttpResponse;
  write: cgiNode.CgiHttpResponse['write'];
  ready(): Promise<this>;

  static CgiHttpContext: typeof CgiHttpContext;
  static views: {
    render(view: string, locals?: Record<string, any>, options?: cgiNode.RenderOptions): string | Promise<string>;
    resolve(view: string, root?: string): string;
    defaultRoot(env?: NodeJS.ProcessEnv): string;
    register(engine: cgiNode.ViewEngine): void;
    has(ext: string): boolean;
    extensions(): string[];
  };
  static register(options?: object): void;
}

declare namespace CgiHttpContext {
  export type Request = cgiNode.CgiHttpRequest;
  export type Response = cgiNode.CgiHttpResponse;
  export type UploadedFile = cgiNode.UploadedFile;
  export type ViewProps<T = Record<string, any>> = cgiNode.ViewProps<T>;
  export type ViewEngine = cgiNode.ViewEngine;
}

export = CgiHttpContext;
