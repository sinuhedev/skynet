# llamm.cpp
https://llama.app/

# to start
```sh
docker compose up
```

# model gemma-3-1b-it-q4_0.gguf
https://huggingface.co/google/gemma-3-1b-it-qat-q4_0-gguf/tree/main


```sh

curl http://localhost:8080/health

curl http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer 123" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "gemma",
    "messages": [
      {
        "role": "user",
        "content": "Hola Gemma"
      }
    ]
  }' | jq

```