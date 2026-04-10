# Ollama MCP Server

An implementation of the [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server for [Ollama](https://ollama.com/), enabling Antigravity or other MCP-compatible clients to interact with local Large Language Models.

## Features

This server provides tools to:
- **`list_models`**: List all locally installed Ollama models.
- **`show_model`**: Get detailed information about a specific model.
- **`generate`**: Generate text completions from a prompt.
- **`chat`**: Conduct multi-turn conversations with history.
- **`pull_model`**: Download new models from the Ollama library.
- **`delete_model`**: Remove locally installed models.
- **`list_running`**: See which models are currently loaded in VRAM/RAM.
- **`generate_embeddings`**: Generate vector embeddings for text.

## Prerequisites

1.  **Ollama**: Install from [ollama.com](https://ollama.com/) and ensure it is running.
2.  **Node.js**: Version 18 or higher.

## Installation

```bash
git clone <repository-url>
cd ollama-mcp-server
npm install
npm run build
```

## Running

You can start the server directly using Node:

```bash
npm start
```

## Configuration for Antigravity

Add the following to your Antigravity MCP configuration:

```json
{
  "mcpServers": {
    "ollama": {
      "command": "node",
      "args": ["<path-to-your-project>/build/index.js"],
      "env": {
        "OLLAMA_HOST": "http://localhost:11434"
      }
    }
  }
}
```

## License

MIT
