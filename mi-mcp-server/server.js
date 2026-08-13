import { NodeStreamableHTTPServerTransport } from "@modelcontextprotocol/node";
import { McpServer } from "@modelcontextprotocol/server";
import cors from "cors";
import express from "express";
import { z } from "zod";

const PORT = 8081;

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

function createServer() {
	const server = new McpServer({
		name: "mi-mcp-server",
		version: "1.0.0",
	});

	server.registerTool(
		"consultar_pedido",
		{
			description:
				"Obtiene el estado y detalle de un pedido por su ID (ej. P-1024)",
			inputSchema: z.object({
				pedido_id: z.string().describe("Identificador del pedido, ej. P-1024"),
			}),
		},
		async ({ pedido_id }) => {
			const id = String(pedido_id || "").toUpperCase();
			const p = DB[id];
			if (!p) {
				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({ error: `Pedido ${id} no encontrado` }),
						},
					],
					isError: true,
				};
			}
			return {
				content: [{ type: "text", text: JSON.stringify(p, null, 2) }],
			};
		},
	);

	server.registerTool(
		"cancelar_pedido",
		{
			description:
				"Cancela un pedido. Solo usar tras confirmar con el usuario.",
			inputSchema: z.object({
				pedido_id: z.string().describe("Identificador del pedido a cancelar"),
			}),
		},
		async ({ pedido_id }) => {
			const id = String(pedido_id || "").toUpperCase();
			const p = DB[id];
			if (!p) {
				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({ error: `Pedido ${id} no encontrado` }),
						},
					],
					isError: true,
				};
			}
			if (p.estado === "entregado") {
				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								error: "No se puede cancelar un pedido ya entregado",
							}),
						},
					],
					isError: true,
				};
			}
			if (p.estado === "cancelado") {
				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								ok: true,
								mensaje: "Ya estaba cancelado",
								id,
							}),
						},
					],
				};
			}
			p.estado = "cancelado";
			p.actualizado = new Date().toISOString().slice(0, 10);
			return {
				content: [
					{
						type: "text",
						text: JSON.stringify(
							{ ok: true, mensaje: "Pedido cancelado", pedido: p },
							null,
							2,
						),
					},
				],
			};
		},
	);

	server.registerTool(
		"ping-mcp",
		{
			description: "ping-pong-mcp",
		},
		async () => ({
			content: [{ type: "text", text: "pong-mcp" }],
		}),
	);

	server.registerTool(
		"sumar",
		{
			description: "Suma dos números enteros",
			inputSchema: z.object({
				a: z.number().describe("Primer número"),
				b: z.number().describe("Segundo número"),
			}),
		},
		async ({ a, b }) => ({
			content: [{ type: "text", text: `Resultado: ${a + b}` }],
		}),
	);

	server.registerTool(
		"listar_archivos",
		{
			description: "Lista los archivos de un directorio",
			inputSchema: z.object({
				directorio: z.string().default(".").describe("Ruta del directorio"),
			}),
		},
		async ({ directorio }) => {
			const fs = await import("node:fs/promises");
			try {
				const files = await fs.readdir(directorio);
				return {
					content: [{ type: "text", text: files.join("\n") || "(vacío)" }],
				};
			} catch (err) {
				return {
					content: [{ type: "text", text: `Error: ${err.message}` }],
					isError: true,
				};
			}
		},
	);

	server.registerTool(
		"hora_actual",
		{
			description: "Devuelve la fecha y hora actual",
			inputSchema: z.object({}),
		},
		async () => ({
			content: [{ type: "text", text: new Date().toLocaleString("es-ES") }],
		}),
	);

	return server;
}

const app = express();
app.use(express.json({ limit: "4mb" }));

app.use(
	cors({
		origin: true,
		methods: ["GET", "POST", "DELETE", "OPTIONS"],
		allowedHeaders: [
			"Content-Type",
			"Accept",
			"Mcp-Session-Id",
			"Last-Event-ID",
		],
		exposedHeaders: ["Mcp-Session-Id"],
	}),
);

app.post("/mcp", async (req, res) => {
	try {
		const server = createServer();
		const transport = new NodeStreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
		});

		res.on("close", () => {
			transport.close?.();
			server.close?.();
		});

		await server.connect(transport);
		await transport.handleRequest(req, res, req.body);
	} catch (err) {
		console.error("Error en /mcp:", err);
		if (!res.headersSent) {
			res.status(500).json({
				jsonrpc: "2.0",
				error: { code: -32603, message: "Internal server error" },
				id: null,
			});
		}
	}
});

app.get("/mcp", (_req, res) => {
	res.status(405).json({
		jsonrpc: "2.0",
		error: { code: -32000, message: "Method not allowed" },
		id: null,
	});
});

app.get("/health", (_req, res) => {
	res.json({ status: "ok", server: "mi-mcp-server", port: PORT });
});

app.listen(PORT, "0.0.0.0", () => {
	console.error(`MCP server listo → http://127.0.0.1:${PORT}/mcp`);
	console.error(`Health check  → http://127.0.0.1:${PORT}/health`);
});
