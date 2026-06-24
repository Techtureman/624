# Deepfake Watermark Arena 项目说明

这是一个用于深伪换脸模型水印鲁棒性验证的可视化测试项目。项目由本地前端、后端接口封装、远程 AutoDL 后端和测试数据目录组成，主要用于上传源图、目标图和可选水印，调用深伪模型推理，并查看输出图像、恢复水印和准确率指标。

根目录原来的启动说明、前后端连接说明、前端功能说明和模型接口说明已经合并到本文件，避免多个 Markdown 文档分散维护。

## 项目结构

```text
D:\competition
├─ backend_export        本地后端导出版本，包含 backend.py
├─ config                本机连接配置，不保存服务器密码
├─ data                  测试数据
├─ frontend              React + Vite 前端
├─ logs                  启动日志
├─ scripts               一键启动和连接脚本
├─ CONFIGURE_CONNECTION.cmd
├─ START_PROJECT.cmd
└─ OPEN_PROJECT.cmd
```

关键地址：

```text
前端页面:          http://127.0.0.1:5175/
远程后端本地入口:  http://127.0.0.1:18000/
本地后端默认入口:  http://127.0.0.1:8000/
```

## 一键启动

平时使用时，先确认 AutoDL 服务器已经开机，然后双击：

```text
START_PROJECT.cmd
```

启动器会自动完成这些事情：

1. 读取 `config\connection.json`。
2. 按配置启动远程后端，或启动本地 `backend_export\backend.py`。
3. 如果是远程模式，建立本机到服务器后端的 SSH 通道。
4. 启动前端开发服务。
5. 打开 `http://127.0.0.1:5175/`。

如果前端已经启动，只想重新打开页面，可以双击：

```text
OPEN_PROJECT.cmd
```

如果第一次在新电脑使用，或服务器端口、登录方式、远程目录发生变化，双击：

```text
CONFIGURE_CONNECTION.cmd
```

它会引导你重新填写连接配置。配置文件位于：

```text
config\connection.json
```

这个文件只用于保存连接地址、端口、用户名、远程项目目录等信息。不要把服务器密码写入任何项目文件。推荐使用 SSH key 免密登录；如果没有免密登录，启动器会在当次启动过程中临时询问密码，不会保存密码。

## 正常使用流程

1. 打开前端页面 `http://127.0.0.1:5175/`。
2. 选择一个模型，例如 `SimSwap`。
3. 上传源图 `source_image`。
4. 上传目标图 `target_image`。
5. 可选上传水印 `watermark`。
6. 点击运行推理。
7. 查看输出图像、水印恢复图、定位图和指标。

水印可以从这里选择：

```text
data\watermark_optional\official_512_16\png_samples
```

示例文件：

```text
watermark_512_16_0001.png
```

如果不上传水印，后端会自动生成水印。

## 测试数据目录

```text
data
├─ source_image          源图目录
├─ target_image          目标图目录
├─ watermark_optional    可选水印目录
└─ lfw112                原始 LFW112 图片备份
```

当前整理规则：

- `source_image`：每个人的第一张图片优先作为源图。
- `target_image`：同一人后续图片和其他测试目标图作为目标图。
- `watermark_optional`：存放官方水印样例和可直接上传的 PNG 水印。

官方水印样例来自 `wangty1/FractalForensics` 项目的 `512_16` 测试水印，已整理为前端可上传 PNG：

```text
data\watermark_optional\official_512_16\watermarks_test.npy
data\watermark_optional\official_512_16\png_samples
```

## 前端说明

前端位于：

```text
frontend
```

技术栈：

| 类型 | 内容 |
| --- | --- |
| 框架 | React |
| 语言 | TypeScript / TSX / CSS |
| 构建工具 | Vite |
| 图标 | lucide-react |
| 后端通信 | REST API + FormData |

前端主要功能：

- 七个深伪模型选择与展示。
- 源图、目标图、水印上传。
- 推理过程状态显示。
- 输出图像、水印恢复图、定位图展示。
- Bit Accuracy、Patch Accuracy 等指标展示。
- 模型表现排行。
- Markdown 分析报告导出。

单独调试前端：

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5175
```

构建检查：

```powershell
cd frontend
npm run lint
npm run build
```

前端读取后端地址的环境变量是：

```text
VITE_API_BASE_URL
```

一键启动脚本会自动设置它，通常不需要手动改。

## 后端说明

本地导出的后端入口：

```text
backend_export\backend.py
```

远程模式下，主体后端运行在 AutoDL 服务器的 FractalForensics 项目目录中。本地前端通过 SSH 通道访问远程后端，所以浏览器里看到的后端地址仍然是 `127.0.0.1`。

本地模式下，后端默认使用：

```text
http://127.0.0.1:8000/
```

后端运行时读取：

```text
FF_HOST
FF_PORT
```

如果需要单独启动本地后端，可以在准备好依赖和模型文件后运行：

```powershell
$env:FF_HOST="127.0.0.1"
$env:FF_PORT="8000"
python backend_export\backend.py
```

## API 接口

### 健康检查

```http
GET /health
```

用于确认后端是否正常启动。

### 获取模型列表

```http
GET /api/models
```

返回当前支持的模型：

```text
SimSwap
UniFace
E4S
DiffSwap
StarGAN
StyleMask
HyperReenact
```

### 发起推理

```http
POST /api/infer
```

请求格式为 `multipart/form-data`：

| 字段名 | 是否必填 | 说明 |
| --- | --- | --- |
| `model_name` | 必填 | 七个模型之一 |
| `source_image` | 必填 | 源图 |
| `target_image` | 必填 | 目标图 |
| `watermark` | 可选 | 水印图 |

典型返回：

```json
{
  "model_name": "SimSwap",
  "status": "ok",
  "output_image_url": "/outputs/xxx.png",
  "watermark_image_url": "/outputs/xxx-watermark.png",
  "localization_image_url": "/outputs/xxx-localization.png",
  "backend_mode": "real",
  "metrics": {
    "accuracy": 0.6060546875,
    "accuracy_patch": 0.09921875
  }
}
```

输出文件通过下面的路径读取：

```http
GET /outputs/<filename>
```

## 模型接口摘要

当前前端和后端统一支持七个模型：

| 模型 | 调用特点 |
| --- | --- |
| SimSwap | Tensor 输入输出 |
| UniFace | Tensor 输入输出 |
| E4S | Tensor 输入输出 |
| DiffSwap | 图片路径输入，内部单独处理 |
| StarGAN | Tensor 输入输出 |
| StyleMask | Tensor 输入输出 |
| HyperReenact | Tensor 输入输出 |

除了 `DiffSwap`，其余模型通常使用统一形式：

```python
output_tensor = deepfake_model([img_wtm, img, device])
```

`DiffSwap` 需要保存临时图片后再调用：

```python
output_tensor = diffswap_model(source_path, target_path, source_name, target_name)
```

因此如果 `DiffSwap` 出现失败，常见原因是人脸检测没有成功。

## 常见问题

### 双击启动后半天没反应

先等 1 到 2 分钟，首次启动可能会安装前端依赖、等待服务器响应或建立 SSH 通道。然后检查：

```text
logs\startup.log
```

也可以分别打开：

```text
http://127.0.0.1:5175/
http://127.0.0.1:18000/health
```

如果前端打不开，说明前端服务没有启动成功。如果 `/health` 打不开，通常是远程服务器没开、SSH 端口变化、后端没有启动，或通道没有建立。

### 服务器端口变了

双击：

```text
CONFIGURE_CONNECTION.cmd
```

重新填写新的 SSH 地址和端口。

### 不想每次输入密码

推荐配置 SSH key 免密登录。不要把服务器密码写进 README、脚本、配置文件或任何项目文件。

### 前端提示后端不可用

确认后端健康检查能打开：

```text
http://127.0.0.1:18000/health
```

远程模式下如果这个地址不通，优先检查 AutoDL 服务器是否开机、SSH 端口是否正确、远程项目目录是否存在。

### 水印目录为空或不知道选哪个

使用官方整理好的 PNG 水印：

```text
data\watermark_optional\official_512_16\png_samples
```

任选一个 `watermark_512_16_xxxx.png` 上传即可。

### 输出结果是 fallback

返回中的 `backend_mode` 如果是 `fallback`，说明真实模型推理失败，后端用了兜底图像生成逻辑。真实模型正常时一般会返回：

```text
backend_mode: real
```

遇到 fallback 时，优先换一组人脸更清晰的源图和目标图测试。

## 维护建议

- 根目录保留这一个总 README，避免说明分散。
- 前端子项目的简短说明保留在 `frontend\README.md`。
- 连接信息放在 `config\connection.json`，但不要保存密码。
- 测试结果、临时输出和日志不要当作文档维护。
- 修改启动方式后，同步更新本 README 的“一键启动”和“常见问题”部分。
