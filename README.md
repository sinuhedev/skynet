# llamm.cpp
https://llama.app/

# to start
```sh
docker compose up
```

# models

https://huggingface.co/google/gemma-3-1b-it-qat-q4_0-gguf/blob/main/gemma-3-1b-it-q4_0.gguf

https://huggingface.co/Qwen/Qwen2.5-7B-Instruct-GGUF/blob/main/qwen2.5-7b-instruct-q3_k_m.gguf

https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/main/Qwen3-4B-Q4_K_M.gguf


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
        "content": "Hola"
      }
    ]
  }' | jq

```

## llama-cli
```sh
docker run --rm -it --gpus all -v ./models:/models ghcr.io/ggml-org/llama.cpp:light-cuda -m /models/gemma-3-1b-it-q4_0.gguf -ngl 999 --flash-attn on --ctx-size 8192 --conversation
```


## llama

https://github.com/ggml-org/llama.cpp/releases
https://github.com/ggml-org/llama.cpp/blob/master/docs/docker.md