#!/usr/bin/env node

/**
 * Ollama MCP Server
 *
 * Provides Antigravity Agent Manager with access to local Ollama models
 * through the Model Context Protocol (MCP).
 *
 * Tools:
 *   - list_models:          List locally installed Ollama models
 *   - show_model:           Show detailed model information
 *   - generate:             Generate text from a prompt
 *   - chat:                 Chat with a model (multi-turn)
 *   - pull_model:           Download a model from the Ollama library
 *   - delete_model:         Delete a local model
 *   - list_running:         List models currently loaded in memory
 *   - generate_embeddings:  Generate text embeddings
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { OllamaClient } from "./ollama-client.js";
import {
  ListModelsSchema,
  ShowModelSchema,
  GenerateSchema,
  ChatSchema,
  PullModelSchema,
  DeleteModelSchema,
  ListRunningSchema,
  GenerateEmbeddingsSchema,
  handleListModels,
  handleShowModel,
  handleGenerate,
  handleChat,
  handlePullModel,
  handleDeleteModel,
  handleListRunning,
  handleGenerateEmbeddings,
} from "./tools/index.js";

// ─── Server Setup ──────────────────────────────────────────────

const server = new Server(
  {
    name: "ollama-mcp-server",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

const client = new OllamaClient();

// ─── Tool Listing ──────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "list_models",
        description:
          "List all Ollama models installed locally. Returns model names, sizes, parameter counts, and quantization levels.",
        inputSchema: {
          type: "object" as const,
          properties: {},
          required: [],
        },
      },
      {
        name: "show_model",
        description:
          "Show detailed information about a specific Ollama model, including its parameters, template, system prompt, and capabilities.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description:
                "Name of the model to show information for (e.g. 'llama3.2', 'deepseek-r1')",
            },
          },
          required: ["model"],
        },
      },
      {
        name: "generate",
        description:
          "Generate a text completion using a local Ollama model. Useful for one-shot prompts, code generation, translation, summarization, etc.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description: "Name of the model to use (e.g. 'llama3.2', 'deepseek-r1')",
            },
            prompt: {
              type: "string",
              description: "The prompt to generate a response for",
            },
            system: {
              type: "string",
              description: "System message to set the behavior of the model",
            },
            temperature: {
              type: "number",
              description: "Temperature for generation (0.0 - 2.0). Lower = more deterministic",
            },
            format: {
              type: "string",
              description: "Response format: 'json' for JSON mode",
            },
            num_ctx: {
              type: "number",
              description: "Context window size in tokens",
            },
          },
          required: ["model", "prompt"],
        },
      },
      {
        name: "chat",
        description:
          "Have a multi-turn chat conversation with a local Ollama model. Supports conversation history through message arrays.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description: "Name of the model to use (e.g. 'llama3.2', 'deepseek-r1')",
            },
            messages: {
              type: "array",
              description: "Array of chat messages forming the conversation history",
              items: {
                type: "object",
                properties: {
                  role: {
                    type: "string",
                    enum: ["system", "user", "assistant"],
                    description: "Role of the message sender",
                  },
                  content: {
                    type: "string",
                    description: "Content of the message",
                  },
                },
                required: ["role", "content"],
              },
            },
            temperature: {
              type: "number",
              description: "Temperature for generation (0.0 - 2.0)",
            },
            format: {
              type: "string",
              description: "Response format: 'json' for JSON mode",
            },
            num_ctx: {
              type: "number",
              description: "Context window size in tokens",
            },
          },
          required: ["model", "messages"],
        },
      },
      {
        name: "pull_model",
        description:
          "Download a model from the Ollama library. This may take several minutes depending on model size and network speed.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description:
                "Name of the model to pull (e.g. 'llama3.2', 'deepseek-r1:7b', 'gemma3:4b')",
            },
          },
          required: ["model"],
        },
      },
      {
        name: "delete_model",
        description:
          "Delete a locally installed Ollama model and its data. This action is irreversible.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description: "Name of the model to delete (e.g. 'llama3.2:latest')",
            },
          },
          required: ["model"],
        },
      },
      {
        name: "list_running",
        description:
          "List Ollama models currently loaded into memory (GPU/CPU). Shows VRAM usage and expiration time.",
        inputSchema: {
          type: "object" as const,
          properties: {},
          required: [],
        },
      },
      {
        name: "generate_embeddings",
        description:
          "Generate embedding vectors from text using an Ollama embedding model. Useful for semantic search, RAG, and similarity comparisons.",
        inputSchema: {
          type: "object" as const,
          properties: {
            model: {
              type: "string",
              description:
                "Name of the embedding model (e.g. 'all-minilm', 'nomic-embed-text')",
            },
            input: {
              oneOf: [
                { type: "string", description: "Single text input" },
                {
                  type: "array",
                  items: { type: "string" },
                  description: "Array of text inputs",
                },
              ],
              description: "Text or array of texts to generate embeddings for",
            },
          },
          required: ["model", "input"],
        },
      },
    ],
  };
});

// ─── Tool Execution ────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "list_models":
        return await handleListModels(client);

      case "show_model": {
        const parsed = ShowModelSchema.parse(args);
        return await handleShowModel(client, parsed);
      }

      case "generate": {
        const parsed = GenerateSchema.parse(args);
        return await handleGenerate(client, parsed);
      }

      case "chat": {
        const parsed = ChatSchema.parse(args);
        return await handleChat(client, parsed);
      }

      case "pull_model": {
        const parsed = PullModelSchema.parse(args);
        return await handlePullModel(client, parsed);
      }

      case "delete_model": {
        const parsed = DeleteModelSchema.parse(args);
        return await handleDeleteModel(client, parsed);
      }

      case "list_running":
        return await handleListRunning(client);

      case "generate_embeddings": {
        const parsed = GenerateEmbeddingsSchema.parse(args);
        return await handleGenerateEmbeddings(client, parsed);
      }

      default:
        return {
          content: [
            {
              type: "text" as const,
              text: `Unknown tool: ${name}`,
            },
          ],
          isError: true,
        };
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      content: [
        {
          type: "text" as const,
          text: `Error executing tool "${name}": ${message}`,
        },
      ],
      isError: true,
    };
  }
});

// ─── Start Server ──────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Log to stderr so it doesn't interfere with MCP protocol on stdout
  console.error("Ollama MCP Server started successfully");
  console.error(`Ollama host: ${process.env.OLLAMA_HOST || "http://localhost:11434"}`);
}

main().catch((error) => {
  console.error("Fatal error starting Ollama MCP Server:", error);
  process.exit(1);
});
