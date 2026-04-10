/**
 * Ollama HTTP Client
 *
 * Encapsulates all REST API calls to the local Ollama server.
 * Supports OLLAMA_HOST environment variable for custom host configuration.
 */

export interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details: {
    parent_model: string;
    format: string;
    family: string;
    families: string[];
    parameter_size: string;
    quantization_level: string;
  };
}

export interface OllamaRunningModel extends OllamaModel {
  expires_at: string;
  size_vram: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  images?: string[];
}

export interface GenerateResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
  done_reason?: string;
  context?: number[];
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface ChatResponse {
  model: string;
  created_at: string;
  message: {
    role: string;
    content: string;
  };
  done: boolean;
  done_reason?: string;
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
  prompt_eval_duration?: number;
  eval_count?: number;
  eval_duration?: number;
}

export interface ShowModelResponse {
  modelfile: string;
  parameters: string;
  template: string;
  details: {
    parent_model: string;
    format: string;
    family: string;
    families: string[];
    parameter_size: string;
    quantization_level: string;
  };
  model_info: Record<string, unknown>;
  capabilities?: string[];
}

export interface EmbedResponse {
  model: string;
  embeddings: number[][];
  total_duration?: number;
  load_duration?: number;
  prompt_eval_count?: number;
}

export class OllamaClient {
  private baseUrl: string;

  constructor() {
    this.baseUrl = process.env.OLLAMA_HOST || "http://localhost:11434";
    // Remove trailing slash if present
    if (this.baseUrl.endsWith("/")) {
      this.baseUrl = this.baseUrl.slice(0, -1);
    }
  }

  /**
   * Check if the Ollama server is reachable
   */
  async checkConnection(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/version`, {
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * GET /api/version — Get Ollama version
   */
  async getVersion(): Promise<string> {
    const response = await this.request("GET", "/api/version");
    return response.version;
  }

  /**
   * GET /api/tags — List locally available models
   */
  async listModels(): Promise<OllamaModel[]> {
    const response = await this.request("GET", "/api/tags");
    return response.models || [];
  }

  /**
   * POST /api/show — Show model information
   */
  async showModel(model: string): Promise<ShowModelResponse> {
    return await this.request("POST", "/api/show", { model });
  }

  /**
   * POST /api/generate — Generate text completion (non-streaming)
   */
  async generate(params: {
    model: string;
    prompt: string;
    system?: string;
    temperature?: number;
    format?: string | object;
    num_ctx?: number;
  }): Promise<GenerateResponse> {
    const body: Record<string, unknown> = {
      model: params.model,
      prompt: params.prompt,
      stream: false,
    };

    if (params.system) body.system = params.system;
    if (params.format) body.format = params.format;
    if (params.temperature !== undefined || params.num_ctx !== undefined) {
      const options: Record<string, unknown> = {};
      if (params.temperature !== undefined) options.temperature = params.temperature;
      if (params.num_ctx !== undefined) options.num_ctx = params.num_ctx;
      body.options = options;
    }

    return await this.request("POST", "/api/generate", body);
  }

  /**
   * POST /api/chat — Chat completion (non-streaming)
   */
  async chat(params: {
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    format?: string | object;
    num_ctx?: number;
  }): Promise<ChatResponse> {
    const body: Record<string, unknown> = {
      model: params.model,
      messages: params.messages,
      stream: false,
    };

    if (params.format) body.format = params.format;
    if (params.temperature !== undefined || params.num_ctx !== undefined) {
      const options: Record<string, unknown> = {};
      if (params.temperature !== undefined) options.temperature = params.temperature;
      if (params.num_ctx !== undefined) options.num_ctx = params.num_ctx;
      body.options = options;
    }

    return await this.request("POST", "/api/chat", body);
  }

  /**
   * POST /api/pull — Pull a model from the Ollama library (non-streaming)
   */
  async pullModel(model: string): Promise<{ status: string }> {
    return await this.request("POST", "/api/pull", {
      model,
      stream: false,
    });
  }

  /**
   * DELETE /api/delete — Delete a model
   */
  async deleteModel(model: string): Promise<void> {
    const response = await fetch(`${this.baseUrl}/api/delete`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `Ollama API error (${response.status}): ${errorText}`
      );
    }
  }

  /**
   * GET /api/ps — List currently loaded/running models
   */
  async listRunning(): Promise<OllamaRunningModel[]> {
    const response = await this.request("GET", "/api/ps");
    return response.models || [];
  }

  /**
   * POST /api/embed — Generate embeddings
   */
  async generateEmbeddings(params: {
    model: string;
    input: string | string[];
  }): Promise<EmbedResponse> {
    return await this.request("POST", "/api/embed", {
      model: params.model,
      input: params.input,
    });
  }

  /**
   * Generic request helper
   */
  private async request(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown
  ): Promise<any> {
    const url = `${this.baseUrl}${path}`;

    const options: RequestInit = {
      method,
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(300000), // 5 minute timeout for large operations
    };

    if (body && method !== "GET") {
      options.body = JSON.stringify(body);
    }

    let response: Response;
    try {
      response = await fetch(url, options);
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new Error(
          `Ollama request timed out. Is Ollama running at ${this.baseUrl}?`
        );
      }
      throw new Error(
        `Failed to connect to Ollama at ${this.baseUrl}. Is Ollama running? Error: ${error instanceof Error ? error.message : String(error)}`
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      throw new Error(
        `Ollama API error (${response.status}): ${errorText}`
      );
    }

    const text = await response.text();
    if (!text) return {};

    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }
}
