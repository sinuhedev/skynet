/**
 * Skill "Soporte pedidos" con llama.cpp (function calling)
 * Uso: node skill-soporte.js "¿Qué pasó con el pedido P-1024?"
 */

const LLAMA_URL =
	process.env.LLAMA_URL || "http://127.0.0.1:9931/v1/chat/completions";
const MAX_STEPS = 5;

// --- Skill: instrucciones ---
const SYSTEM_SKILL = `Eres el asistente de soporte de pedidos.

REGLAS OBLIGATORIAS:
1. Si el usuario pregunta por un pedido, usa la tool consultar_pedido.
2. Si quiere cancelar: primero consultar_pedido, luego pide confirmación explícita; solo entonces usa cancelar_pedido.
3. Nunca inventes estados, fechas ni IDs.
4. Si falta el número de pedido, pregunta antes de llamar tools.
5. Responde en español, breve y claro.
6. Cuando uses una tool, no inventes el resultado: espera el resultado real.`;

// --- Tools (formato OpenAI para llama-server) ---
const tools = [
	{
		type: "function",
		function: {
			name: "consultar_pedido",
			description:
				"Obtiene el estado y detalle de un pedido por su ID (ej. P-1024)",
			parameters: {
				type: "object",
				properties: {
					pedido_id: {
						type: "string",
						description: "Identificador del pedido, por ejemplo P-1024",
					},
				},
				required: ["pedido_id"],
			},
		},
	},
	{
		type: "function",
		function: {
			name: "cancelar_pedido",
			description:
				"Cancela un pedido. Solo usar tras confirmar con el usuario.",
			parameters: {
				type: "object",
				properties: {
					pedido_id: {
						type: "string",
						description: "Identificador del pedido a cancelar",
					},
				},
				required: ["pedido_id"],
			},
		},
	},
];

// --- Mock de “backend” / MCP (sustituible por callTool real) ---
const DB = {
	"P-1024": {
		id: "P-1024",
		estado: "en_transito",
		cliente: "Ana López",
		total: 89.5,
		actualizado: "2026-08-11",
	},
	"P-2001": {
		id: "P-2001",
		estado: "entregado",
		cliente: "Carlos Ruiz",
		total: 45.0,
		actualizado: "2026-08-05",
	},
};

async function ejecutarTool(name, args) {
	if (name === "consultar_pedido") {
		const id = String(args.pedido_id || "").toUpperCase();
		const p = DB[id];
		if (!p) {
			return JSON.stringify({ error: `Pedido ${id} no encontrado` });
		}
		return JSON.stringify(p, null, 2);
	}

	if (name === "cancelar_pedido") {
		const id = String(args.pedido_id || "").toUpperCase();
		const p = DB[id];
		if (!p) {
			return JSON.stringify({ error: `Pedido ${id} no encontrado` });
		}
		if (p.estado === "entregado") {
			return JSON.stringify({
				error: "No se puede cancelar un pedido ya entregado",
			});
		}
		if (p.estado === "cancelado") {
			return JSON.stringify({ ok: true, mensaje: "Ya estaba cancelado", id });
		}
		p.estado = "cancelado";
		p.actualizado = new Date().toISOString().slice(0, 10);
		return JSON.stringify({
			ok: true,
			mensaje: "Pedido cancelado",
			pedido: p,
		});
	}

	return JSON.stringify({ error: `Tool desconocida: ${name}` });
}

// --- Llama ---
async function llamaChat(messages) {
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

	if (!res.ok) {
		throw new Error(`llama ${res.status}: ${await res.text()}`);
	}

	const data = await res.json();
	return data.choices[0].message;
}

// --- Agent loop (skill en acción) ---
async function runSkill(userText) {
	const messages = [
		{ role: "system", content: SYSTEM_SKILL },
		{ role: "user", content: userText },
	];

	for (let step = 0; step < MAX_STEPS; step++) {
		const msg = await llamaChat(messages);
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

			console.error(`[skill] tool → ${name}`, args);
			const result = await ejecutarTool(name, args);
			console.error(`[skill] result ←`, result);

			messages.push({
				role: "tool",
				tool_call_id: call.id,
				content: result,
			});
		}
	}

	return "Límite de pasos de la skill alcanzado.";
}

// --- main ---
const pregunta =
	process.argv.slice(2).join(" ") || "¿Qué estado tiene el pedido P-1024?";

console.error("Skill: soporte_pedidos");
console.error("Usuario:", pregunta);

runSkill(pregunta)
	.then((respuesta) => {
		console.log("\n=== Respuesta ===\n");
		console.log(respuesta);
	})
	.catch((err) => {
		console.error(err);
		process.exit(1);
	});
