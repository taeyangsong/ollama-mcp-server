/**
 * Tool definitions for the Ollama MCP Server
 *
 * Each tool maps to an Ollama REST API endpoint and provides
 * typed input schemas using Zod for validation.
 */

import { z } from "zod";
import { OllamaClient } from "../ollama-client.js";

// ─── Helper ────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let size = bytes;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

function formatNanoseconds(ns: number): string {
  if (ns < 1_000_000) return `${(ns / 1_000).toFixed(1)}µs`;
  if (ns < 1_000_000_000) return `${(ns / 1_000_000).toFixed(1)}ms`;
  return `${(ns / 1_000_000_000).toFixed(2)}s`;
}

// ─── Schemas ───────────────────────────────────────────────────

export const ListModelsSchema = z.object({});

export const ShowModelSchema = z.object({
  model: z.string().describe("Name of the model to show information for (e.g. 'llama3.2', 'deepseek-r1')"),
});

export const GenerateSchema = z.object({
  model: z.string().describe("Name of the model to use (e.g. 'llama3.2', 'deepseek-r1')"),
  prompt: z.string().describe("The prompt to generate a response for"),
  system: z.string().optional().describe("System message to set the behavior of the model"),
  temperature: z.number().min(0).max(2).optional().describe("Temperature for generation (0.0 - 2.0). Lower = more deterministic"),
  format: z.string().optional().describe("Response format: 'json' for JSON mode"),
  num_ctx: z.number().optional().describe("Context window size in tokens"),
});

export const ChatSchema = z.object({
  model: z.string().describe("Name of the model to use (e.g. 'llama3.2', 'deepseek-r1')"),
  messages: z.array(
    z.object({
      role: z.enum(["system", "user", "assistant"]).describe("Role of the message sender"),
      content: z.string().describe("Content of the message"),
    })
  ).describe("Array of chat messages forming the conversation history"),
  temperature: z.number().min(0).max(2).optional().describe("Temperature for generation (0.0 - 2.0)"),
  format: z.string().optional().describe("Response format: 'json' for JSON mode"),
  num_ctx: z.number().optional().describe("Context window size in tokens"),
});

export const PullModelSchema = z.object({
  model: z.string().describe("Name of the model to pull from the Ollama library (e.g. 'llama3.2', 'deepseek-r1:7b')"),
});

export const DeleteModelSchema = z.object({
  model: z.string().describe("Name of the model to delete (e.g. 'llama3.2:latest')"),
});

export const ListRunningSchema = z.object({});

export const GenerateEmbeddingsSchema = z.object({
  model: z.string().describe("Name of the embedding model to use (e.g. 'all-minilm', 'nomic-embed-text')"),
  input: z.union([
    z.string().describe("Single text input"),
    z.array(z.string()).describe("Array of text inputs"),
  ]).describe("Text or array of texts to generate embeddings for"),
});

// ─── Tool Handlers ─────────────────────────────────────────────

export async function handleListModels(client: OllamaClient) {
  const models = await client.listModels();

  if (models.length === 0) {
    return {
      content: [
        {
          type: "text" as const,
          text: "No models found. Use the `pull_model` tool to download a model (e.g. `ollama pull llama3.2`).",
        },
      ],
    };
  }

  const lines = models.map((m) => {
    return `• **${m.name}** — ${m.details.parameter_size}, ${m.details.quantization_level}, ${formatBytes(m.size)}, family: ${m.details.family}`;
  });

  return {
    content: [
      {
        type: "text" as const,
        text: `Found ${models.length} model(s):\n\n${lines.join("\n")}`,
      },
    ],
  };
}

export async function handleShowModel(
  client: OllamaClient,
  args: z.infer<typeof ShowModelSchema>
) {
  const info = await client.showModel(args.model);

  const sections: string[] = [];
  sections.push(`# Model: ${args.model}`);

  if (info.details) {
    sections.push(`\n## Details`);
    sections.push(`- **Format:** ${info.details.format}`);
    sections.push(`- **Family:** ${info.details.family}`);
    sections.push(`- **Parameter Size:** ${info.details.parameter_size}`);
    sections.push(`- **Quantization:** ${info.details.quantization_level}`);
  }

  if (info.capabilities) {
    sections.push(`\n## Capabilities`);
    sections.push(info.capabilities.join(", "));
  }

  if (info.parameters) {
    sections.push(`\n## Parameters`);
    sections.push("```");
    sections.push(info.parameters);
    sections.push("```");
  }

  if (info.template) {
    sections.push(`\n## Template`);
    sections.push("```");
    sections.push(info.template);
    sections.push("```");
  }

  return {
    content: [{ type: "text" as const, text: sections.join("\n") }],
  };
}

export async function handleGenerate(
  client: OllamaClient,
  args: z.infer<typeof GenerateSchema>
) {
  const result = await client.generate({
    model: args.model,
    prompt: args.prompt,
    system: args.system,
    temperature: args.temperature,
    format: args.format,
    num_ctx: args.num_ctx,
  });

  const meta: string[] = [];
  if (result.eval_count) meta.push(`Tokens: ${result.eval_count}`);
  if (result.total_duration) meta.push(`Total: ${formatNanoseconds(result.total_duration)}`);
  if (result.eval_count && result.eval_duration) {
    const tokPerSec = (result.eval_count / result.eval_duration) * 1e9;
    meta.push(`Speed: ${tokPerSec.toFixed(1)} tok/s`);
  }

  const metaLine = meta.length > 0 ? `\n\n---\n_${meta.join(" | ")}_` : "";

  return {
    content: [
      {
        type: "text" as const,
        text: `${result.response}${metaLine}`,
      },
    ],
  };
}

export async function handleChat(
  client: OllamaClient,
  args: z.infer<typeof ChatSchema>
) {
  const result = await client.chat({
    model: args.model,
    messages: args.messages as any,
    temperature: args.temperature,
    format: args.format,
    num_ctx: args.num_ctx,
  });

  const meta: string[] = [];
  if (result.eval_count) meta.push(`Tokens: ${result.eval_count}`);
  if (result.total_duration) meta.push(`Total: ${formatNanoseconds(result.total_duration)}`);
  if (result.eval_count && result.eval_duration) {
    const tokPerSec = (result.eval_count / result.eval_duration) * 1e9;
    meta.push(`Speed: ${tokPerSec.toFixed(1)} tok/s`);
  }

  const metaLine = meta.length > 0 ? `\n\n---\n_${meta.join(" | ")}_` : "";

  return {
    content: [
      {
        type: "text" as const,
        text: `${result.message.content}${metaLine}`,
      },
    ],
  };
}

export async function handlePullModel(
  client: OllamaClient,
  args: z.infer<typeof PullModelSchema>
) {
  const result = await client.pullModel(args.model);

  return {
    content: [
      {
        type: "text" as const,
        text: `Model pull complete: **${args.model}** — Status: ${result.status}`,
      },
    ],
  };
}

export async function handleDeleteModel(
  client: OllamaClient,
  args: z.infer<typeof DeleteModelSchema>
) {
  await client.deleteModel(args.model);

  return {
    content: [
      {
        type: "text" as const,
        text: `Model **${args.model}** has been successfully deleted.`,
      },
    ],
  };
}

export async function handleListRunning(client: OllamaClient) {
  const models = await client.listRunning();

  if (models.length === 0) {
    return {
      content: [
        {
          type: "text" as const,
          text: "No models are currently loaded in memory.",
        },
      ],
    };
  }

  const lines = models.map((m) => {
    return `• **${m.name}** — VRAM: ${formatBytes(m.size_vram)}, Expires: ${m.expires_at}`;
  });

  return {
    content: [
      {
        type: "text" as const,
        text: `${models.length} model(s) currently loaded:\n\n${lines.join("\n")}`,
      },
    ],
  };
}

export async function handleGenerateEmbeddings(
  client: OllamaClient,
  args: z.infer<typeof GenerateEmbeddingsSchema>
) {
  const result = await client.generateEmbeddings({
    model: args.model,
    input: args.input,
  });

  const count = result.embeddings.length;
  const dims = result.embeddings[0]?.length || 0;

  // For large embeddings, show summary instead of full vectors
  let embeddingDisplay: string;
  if (dims > 20) {
    embeddingDisplay = result.embeddings
      .map((emb, i) => {
        const preview = emb.slice(0, 5).map((v) => v.toFixed(6)).join(", ");
        return `  Vector ${i + 1}: [${preview}, ... ] (${dims} dimensions)`;
      })
      .join("\n");
  } else {
    embeddingDisplay = result.embeddings
      .map((emb, i) => {
        return `  Vector ${i + 1}: [${emb.map((v) => v.toFixed(6)).join(", ")}]`;
      })
      .join("\n");
  }

  const meta: string[] = [`${count} embedding(s)`, `${dims} dimensions`];
  if (result.total_duration) meta.push(`Time: ${formatNanoseconds(result.total_duration)}`);

  return {
    content: [
      {
        type: "text" as const,
        text: `Embeddings generated (${meta.join(" | ")}):\n\n${embeddingDisplay}`,
      },
    ],
  };
}
