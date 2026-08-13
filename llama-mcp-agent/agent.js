import {
	Client,
	StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

// --- Config ---
const LLAMA_URL =
	process.env.LLAMA_URL || "http://127.0.0.1:9931/v1/chat/completions";
// Desde el host: host.docker.internal o IP del host si MCP está en Docker
const MCP_URL = process.env.MCP_URL || "http://127.0.0.1:8081/mcp";
const MAX_STEPS = 5;

// --- MCP client ---
let mcpClient = null;

async function connectMcp() {
	if (mcpClient) return mcpClient;

	const transport = new StreamableHTTPClientTransport(new URL(MCP_URL));
	const client = new Client({ name: "llama-mcp-agent", version: "1.0.0" });
	await client.connect(transport);
	mcpClient = client;
	return client;
}

async function listMcpTools() {
	const client = await connectMcp();
	const { tools } = await client.listTools();
	return tools;
}

async function callMcpTool(name, args) {
	const client = await connectMcp();
	const result = await client.callTool({ name, arguments: args || {} });

	// Unir content de texto
	if (result?.content && Array.isArray(result.content)) {
		return result.content
			.map((c) => (c.type === "text" ? c.text : JSON.stringify(c)))
			.join("\n");
	}
	return JSON.stringify(result);
}

// MCP tools → formato OpenAI para llama-server
function mcpToolsToOpenAI(mcpTools) {
	return mcpTools.map((t) => ({
		type: "function",
		function: {
			name: t.name,
			description: t.description || t.name,
			parameters: t.inputSchema || {
				type: "object",
				properties: {},
			},
		},
	}));
}

// --- Llama chat ---
async function llamaChat(messages, tools) {
	const res = await fetch(LLAMA_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			messages,
			tools,
			tool_choice: "auto",
			temperature: 0.2,
			max_tokens: 1024,
		}),
	});

	if (!res.ok) {
		const text = await res.text();
		throw new Error(`llama ${res.status}: ${text}`);
	}

	const data = await res.json();
	return data.choices[0].message;
}

// --- Agent loop ---
async function agent(userText) {
	const mcpTools = await listMcpTools();
	const tools = mcpToolsToOpenAI(mcpTools);

	console.error("Tools MCP:", mcpTools.map((t) => t.name).join(", "));

	const messages = [{ role: "user", content: userText }];

	for (let step = 0; step < MAX_STEPS; step++) {
		const msg = await llamaChat(messages, tools);
		messages.push(msg);

		// Respuesta final (sin tools)
		if (!msg.tool_calls?.length) {
			return msg.content || "";
		}

		// Ejecutar cada tool en MCP
		for (const call of msg.tool_calls) {
			const name = call.function.name;
			let args = {};
			try {
				args = JSON.parse(call.function.arguments || "{}");
			} catch {
				args = {};
			}

			console.error(`[${step + 1}] tool →`, name, args);

			let resultText;
			try {
				resultText = await callMcpTool(name, args);
			} catch (err) {
				resultText = `Error ejecutando tool: ${err.message}`;
			}

			console.error(`[${step + 1}] result ←`, resultText.slice(0, 200));

			messages.push({
				role: "tool",
				tool_call_id: call.id,
				content: resultText,
			});
		}
	}

	return "Límite de pasos del agente alcanzado.";
}

// --- main ---
const pregunta =
	process.argv.slice(2).join(" ") ||
	"Usa la tool sumar con a=15 y b=27, y también hora_actual";

agent(pregunta)
	.then((respuesta) => {
		console.log("\n=== Respuesta final ===\n");
		console.log(respuesta);
	})
	.catch((err) => {
		console.error(err);
		process.exit(1);
	})
	.finally(async () => {
		if (mcpClient) {
			try {
				await mcpClient.close();
			} catch {
				/* ignore */
			}
		}
	});
