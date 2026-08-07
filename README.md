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

## llama-cli
```sh
docker run --rm -it --gpus all -v ./models:/models ghcr.io/ggml-org/llama.cpp:light-cuda -m /models/gemma-3-1b-it-q4_0.gguf -ngl 999 --flash-attn on --ctx-size 8192 --conversation
```