import {
	Client,
	StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";

const LLAMA_URL =
	process.env.LLAMA_URL || "http://127.0.0.1:9931/v1/chat/completions";
const MCP_URL = process.env.MCP_URL || "http://127.0.0.1:8081/mcp";
const MAX_STEPS = 5;

const SYSTEM_SKILL = `Eres el asistente de soporte de pedidos.

REGLAS OBLIGATORIAS:
1. Si preguntan por un pedido, usa consultar_pedido.
2. Para cancelar: consultar_pedido → confirmación del usuario → cancelar_pedido.
3. No inventes estados ni IDs.
4. Si falta el número de pedido, pregunta primero.
5. Español, breve y claro.`;

let mcpClient = null;

async function connectMcp() {
	if (mcpClient) return mcpClient;
	const transport = new StreamableHTTPClientTransport(new URL(MCP_URL));
	const client = new Client({ name: "skill-soporte", version: "1.0.0" });
	await client.connect(transport);
	mcpClient = client;
	return client;
}

async function listMcpTools() {
	const client = await connectMcp();
	const { tools } = await client.listTools();
	// Solo tools de esta skill
	return tools.filter((t) =>
		["consultar_pedido", "cancelar_pedido"].includes(t.name),
	);
}

async function callMcpTool(name, args) {
	const client = await connectMcp();
	const result = await client.callTool({ name, arguments: args || {} });
	if (result?.content && Array.isArray(result.content)) {
		return result.content
			.map((c) => (c.type === "text" ? c.text : JSON.stringify(c)))
			.join("\n");
	}
	return JSON.stringify(result);
}

function toOpenAITools(mcpTools) {
	return mcpTools.map((t) => ({
		type: "function",
		function: {
			name: t.name,
			description: t.description || t.name,
			parameters: t.inputSchema || { type: "object", properties: {} },
		},
	}));
}

async function llamaChat(messages, tools) {
	const res = await fetch(LLAMA_URL, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			messages,
			tools,
			tool_choice: "auto",
			temperature: 0.2,
			max_tokens: 512,
		}),
	});
	if (!res.ok) throw new Error(`llama ${res.status}: ${await res.text()}`);
	const data = await res.json();
	return data.choices[0].message;
}

async function runSkill(userText) {
	const mcpTools = await listMcpTools();
	if (!mcpTools.length) {
		throw new Error(
			"No se encontraron tools consultar_pedido / cancelar_pedido en el MCP",
		);
	}
	const tools = toOpenAITools(mcpTools);
	console.error("Tools skill:", mcpTools.map((t) => t.name).join(", "));

	const messages = [
		{ role: "system", content: SYSTEM_SKILL },
		{ role: "user", content: userText },
	];

	for (let step = 0; step < MAX_STEPS; step++) {
		const msg = await llamaChat(messages, tools);
		messages.push(msg);

		if (!msg.tool_calls?.length) {
			return msg.content || "(sin respuesta)";
		}

		for (const call of msg.tool_calls) {
			const name = call.function.name;
			let args = {};
			try {
				args = JSON.parse(call.function.arguments || "{}");
			} catch {
				args = {};
			}
			console.error(`[${step + 1}] MCP →`, name, args);
			let result;
			try {
				result = await callMcpTool(name, args);
			} catch (e) {
				result = `Error: ${e.message}`;
			}
			console.error(`[${step + 1}] ←`, result.slice(0, 300));
			messages.push({
				role: "tool",
				tool_call_id: call.id,
				content: result,
			});
		}
	}
	return "Límite de pasos alcanzado.";
}

const pregunta =
	process.argv.slice(2).join(" ") || "¿Qué estado tiene el pedido P-1024?";

runSkill(pregunta)
	.then((r) => {
		console.log("\n=== Respuesta ===\n");
		console.log(r);
	})
	.catch((e) => {
		console.error(e);
		process.exit(1);
	})
	.finally(async () => {
		try {
			await mcpClient?.close();
		} catch {
			/* ignore */
		}
	});
