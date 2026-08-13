const LLAMA_URL = 'http://127.0.0.1:9931/v1/chat/completions'

// Definición de tools (formato OpenAI)
const tools = [
  {
    type: 'function',
    function: {
      name: 'sumar',
      description: 'Suma dos números enteros',
      parameters: {
        type: 'object',
        properties: {
          a: { type: 'number', description: 'Primer número' },
          b: { type: 'number', description: 'Segundo número' }
        },
        required: ['a', 'b']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'hora_actual',
      description: 'Devuelve la fecha y hora actual',
      parameters: {
        type: 'object',
        properties: {}
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'listar_archivos',
      description: 'Lista archivos de un directorio',
      parameters: {
        type: 'object',
        properties: {
          directorio: {
            type: 'string',
            description: 'Ruta del directorio',
            default: '.'
          }
        }
      }
    }
  }
]

// Ejecutar la tool en tu lado (aquí local; podrías llamar a MCP)
async function ejecutarTool(name, args) {
  if (name === 'sumar') {
    return String(args.a + args.b)
  }
  if (name === 'hora_actual') {
    return new Date().toLocaleString('es-ES')
  }
  if (name === 'listar_archivos') {
    const fs = await import('node:fs/promises')
    const dir = args.directorio || '.'
    try {
      const files = await fs.readdir(dir)
      return files.join('\n') || '(vacío)'
    } catch (e) {
      return `Error: ${e.message}`
    }
  }
  return `Tool desconocida: ${name}`
}

async function chat(messages) {
  const res = await fetch(LLAMA_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages,
      tools,
      tool_choice: 'auto',
      temperature: 0.2,
      max_tokens: 512
    })
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`llama error ${res.status}: ${text}`)
  }

  const data = await res.json()
  return data.choices[0].message
}

async function agent(userText) {
  const messages = [{ role: 'user', content: userText }]

  // Hasta 5 vueltas de tool calling
  for (let i = 0; i < 5; i++) {
    const msg = await chat(messages)
    messages.push(msg)

    // Sin tool calls → respuesta final
    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      return msg.content || ''
    }

    // Ejecutar cada tool y devolver resultado
    for (const call of msg.tool_calls) {
      const name = call.function.name
      let args = {}
      try {
        args = JSON.parse(call.function.arguments || '{}')
      } catch {
        args = {}
      }

      console.error(`[tool] ${name}`, args)
      const result = await ejecutarTool(name, args)
      console.error(`[result]`, result)

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: result
      })
    }
  }

  return 'Se alcanzó el límite de pasos de tools.'
}

// --- uso ---
const pregunta = process.argv[2] || 'Suma 15 y 27, y dime qué hora es'

agent(pregunta)
  .then((respuesta) => {
    console.log('\nRespuesta final:\n', respuesta)
  })
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
