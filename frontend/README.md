# Deepfake Watermark Robustness Lab Frontend

竞赛展示级前端，用于对接当前目录 `MODEL_INTERFACES.md` 中定义的后端 API。

## Interface Contract

前端严格调用两个接口：

- `GET /api/models`
- `POST /api/infer`

`POST /api/infer` 使用 `FormData`：

- `model_name`: `SimSwap | UniFace | E4S | DiffSwap | StarGAN | StyleMask | HyperReenact`
- `source_image`: 源图文件
- `target_image`: 目标图文件
- `watermark`: 可选水印文件

支持后端返回：

```json
{
  "model_name": "SimSwap",
  "status": "ok",
  "output_image_url": "/outputs/xxx.png",
  "metrics": {
    "accuracy": 0.6060546875,
    "accuracy_patch": 0.09921875
  }
}
```

也兼容 `output_image_base64` 或 `output_image` 字段。失败态会展示后端 `error`。

## Development

```bash
npm install
npm run dev
```

如果后端不与前端同源，创建 `.env.local`：

```bash
VITE_API_BASE_URL=http://127.0.0.1:8000
```

## Quality Checks

```bash
npm run lint
npm run build
```
