from __future__ import annotations

import base64
import hashlib
import io
import json
import mimetypes
import os
import re
import sys
import tempfile
import threading
import time
import traceback
import uuid
from email.parser import BytesParser
from email.policy import default as email_default_policy
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import urlparse

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageOps, ImageStat


ROOT_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = ROOT_DIR / 'outputs'
RESULTS_PATH = ROOT_DIR / 'results' / 'test_results.json'

PYTHON_BIN_DIR = str(Path(sys.executable).resolve().parent)
os.environ['PATH'] = PYTHON_BIN_DIR + os.pathsep + os.environ.get('PATH', '')

MODEL_NAMES = [
    'SimSwap',
    'UniFace',
    'E4S',
    'DiffSwap',
    'StarGAN',
    'StyleMask',
    'HyperReenact',
]

MODEL_RENDER_PRESETS = {
    'SimSwap': {'blend': 0.38, 'brightness': 1.03, 'contrast': 1.04, 'sharpness': 1.05, 'tint': (76, 201, 240)},
    'UniFace': {'blend': 0.34, 'brightness': 1.02, 'contrast': 1.06, 'sharpness': 1.02, 'tint': (246, 193, 119)},
    'E4S': {'blend': 0.30, 'brightness': 1.04, 'contrast': 1.08, 'sharpness': 1.12, 'tint': (133, 220, 184)},
    'DiffSwap': {'blend': 0.46, 'brightness': 0.99, 'contrast': 1.10, 'sharpness': 0.96, 'tint': (240, 93, 94)},
    'StarGAN': {'blend': 0.41, 'brightness': 1.01, 'contrast': 1.02, 'sharpness': 1.03, 'tint': (161, 234, 251)},
    'StyleMask': {'blend': 0.36, 'brightness': 1.00, 'contrast': 1.07, 'sharpness': 1.04, 'tint': (255, 194, 209)},
    'HyperReenact': {'blend': 0.40, 'brightness': 1.02, 'contrast': 1.03, 'sharpness': 1.06, 'tint': (185, 251, 192)},
}

MODEL_RESULTS: Dict[str, Dict[str, float]] = {
    'SimSwap': {'accuracy': 0.583984375, 'accuracy_patch': 0.1},
    'UniFace': {'accuracy': 0.6720703125, 'accuracy_patch': 0.30546875},
    'E4S': {'accuracy': 0.83984375, 'accuracy_patch': 0.665625},
    'DiffSwap': {'accuracy': 0.8919921875, 'accuracy_patch': 0.75703125},
    'StarGAN': {'accuracy': 0.5734375, 'accuracy_patch': 0.10390625},
    'StyleMask': {'accuracy': 0.5853515625, 'accuracy_patch': 0.10703125},
    'HyperReenact': {'accuracy': 0.581640625, 'accuracy_patch': 0.1078125},
}

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
IMAGE_SIZE = 512
ALLOWED_IMAGE_EXTENSIONS = {'.png', '.jpg', '.jpeg'}
ALLOWED_MIME_PREFIXES = ('image/',)
JSON_CONTENT_TYPE = 'application/json; charset=utf-8'

_model_results_lock = threading.Lock()
_real_engine_lock = threading.Lock()
_real_engine: Optional['RealInferenceEngine'] = None


def _load_model_results() -> None:
    global MODEL_RESULTS
    if not RESULTS_PATH.exists():
        return
    try:
        with RESULTS_PATH.open('r', encoding='utf-8') as handle:
            payload = json.load(handle)
        deepfake_items = payload.get('deepfake', [])
        if isinstance(deepfake_items, list):
            merged: Dict[str, Dict[str, float]] = {}
            for item in deepfake_items:
                if not isinstance(item, dict):
                    continue
                model = item.get('model')
                if model in MODEL_NAMES:
                    merged[model] = {
                        'accuracy': float(item.get('accuracy', MODEL_RESULTS[model]['accuracy'])),
                        'accuracy_patch': float(item.get('accuracy_patch', MODEL_RESULTS[model]['accuracy_patch'])),
                    }
            if merged:
                with _model_results_lock:
                    MODEL_RESULTS = {**MODEL_RESULTS, **merged}
    except Exception:
        pass


def _guess_content_type(path: Path) -> str:
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or 'application/octet-stream'


def _json_bytes(payload: Dict[str, Any]) -> bytes:
    return json.dumps(payload, ensure_ascii=False, indent=2).encode('utf-8')


def _safe_filename(filename: str) -> str:
    name = Path(filename).name.strip() or 'upload'
    slug = re.sub(r'[^A-Za-z0-9_.-]+', '_', name)
    return slug[:120] or 'upload'


def _ensure_outputs_dir() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def _parse_content_type_header(value: str) -> tuple[str, Dict[str, str]]:
    message = BytesParser(policy=email_default_policy).parsebytes(f'Content-Type: {value}\r\n\r\n'.encode('utf-8'))
    content_type = message.get_content_type()
    params = {key: param_value for key, param_value in message.get_params(header='content-type')[1:]}
    return content_type, params


def _parse_multipart_form(content_type: str, body: bytes) -> tuple[Dict[str, str], Dict[str, tuple[bytes, str, str]]]:
    header = f'Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n'.encode('utf-8')
    message = BytesParser(policy=email_default_policy).parsebytes(header + body)
    fields: Dict[str, str] = {}
    files: Dict[str, tuple[bytes, str, str]] = {}

    if not message.is_multipart():
        return fields, files

    for part in message.iter_parts():
        if part.get_content_disposition() != 'form-data':
            continue
        name = part.get_param('name', header='content-disposition')
        if not name:
            continue
        filename = part.get_filename()
        payload = part.get_payload(decode=True) or b''
        if filename:
            files[name] = (payload, filename, part.get_content_type())
        else:
            charset = part.get_content_charset() or 'utf-8'
            fields[name] = payload.decode(charset, errors='replace')

    return fields, files


def _parse_upload(files: Dict[str, tuple[bytes, str, str]], field_name: str) -> tuple[Optional[bytes], Optional[str], Optional[str]]:
    upload = files.get(field_name)
    if not upload:
        return None, None, None
    data, filename, content_type = upload
    return data, filename, content_type


def _validate_image_upload(data: Optional[bytes], filename: Optional[str], content_type: Optional[str], required: bool) -> Optional[str]:
    if not data:
        return 'missing file' if required else None
    if len(data) > MAX_UPLOAD_BYTES:
        return f'file too large, must be <= {MAX_UPLOAD_BYTES // (1024 * 1024)}MB'
    suffix = Path(filename or '').suffix.lower()
    if suffix and suffix not in ALLOWED_IMAGE_EXTENSIONS:
        return 'only PNG / JPG / JPEG are supported'
    if content_type and not content_type.startswith(ALLOWED_MIME_PREFIXES):
        return 'uploaded file is not an image'
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.verify()
    except Exception:
        return 'uploaded file cannot be decoded as an image'
    return None


def _open_image(data: bytes) -> Image.Image:
    with Image.open(io.BytesIO(data)) as image:
        return image.convert('RGB')


def _fit_image(image: Image.Image, size: int = IMAGE_SIZE) -> Image.Image:
    return ImageOps.fit(image, (size, size), method=Image.Resampling.LANCZOS)


def _clamp_ratio(value: float) -> float:
    return max(0.0, min(1.0, value))


def _image_stats(image: Image.Image) -> tuple[float, float]:
    small = image.resize((64, 64), Image.Resampling.BILINEAR).convert('L')
    stat = ImageStat.Stat(small)
    mean = (stat.mean[0] if stat.mean else 0.0) / 255.0
    stddev = (stat.stddev[0] if stat.stddev else 0.0) / 128.0
    return _clamp_ratio(mean), _clamp_ratio(stddev)


def _normalized_difference(first: Image.Image, second: Image.Image) -> float:
    first_small = first.resize((64, 64), Image.Resampling.BILINEAR).convert('RGB')
    second_small = second.resize((64, 64), Image.Resampling.BILINEAR).convert('RGB')
    diff = ImageChops.difference(first_small, second_small)
    stat = ImageStat.Stat(diff)
    return _clamp_ratio(sum(stat.mean) / (len(stat.mean) * 255.0))


def _hash_ratio(*chunks: bytes) -> float:
    digest = hashlib.sha256(b'||'.join(chunks)).digest()
    return int.from_bytes(digest[:8], 'big') / float(2**64 - 1)


class RealInferenceEngine:
    def __init__(self) -> None:
        if not (ROOT_DIR / 'model').exists():
            raise RuntimeError('real model tree not found beside backend.py')

        if str(ROOT_DIR) not in sys.path:
            sys.path.insert(0, str(ROOT_DIR))

        import numpy as np  # noqa: PLC0415
        import torch  # noqa: PLC0415
        from project_utils import JsonConfig, denorm, norm, patch_accuracy, wtm_error_rate  # noqa: PLC0415
        from test import initialize_deepfake_model, prepare_model  # noqa: PLC0415

        self.np = np
        self.torch = torch
        self.denorm = denorm
        self.norm = norm
        self.patch_accuracy = patch_accuracy
        self.wtm_error_rate = wtm_error_rate
        self.initialize_deepfake_model = initialize_deepfake_model
        self.prepare_model = prepare_model
        self.lock = threading.Lock()
        self.model_cache: Dict[str, Any] = {}

        configs = JsonConfig()
        configs.load_json_file(str(ROOT_DIR / 'configurations' / 'test_deepfake.json'))
        configs.num_workers = 0
        configs.batch_size = 2
        self.configs = configs
        self.device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
        if self.device.type == 'cuda':
            torch.backends.cudnn.benchmark = True
        self.tester, _ = prepare_model(configs, self.device, loader=False)

    def _image_to_tensor(self, data: bytes):
        image = _fit_image(_open_image(data), self.configs.img_size)
        array = self.np.asarray(image, dtype=self.np.float32) / 255.0
        tensor = self.torch.from_numpy(array).permute(2, 0, 1).unsqueeze(0)
        return (tensor - 0.5) / 0.5

    def _make_watermark(self, source_data: bytes, target_data: bytes, watermark_data: Optional[bytes], model_name: str):
        if watermark_data:
            try:
                size = int(self.configs.wtm_size)
                image = _open_image(watermark_data)
                image = ImageOps.fit(image, (size * 2, size * 2), method=Image.Resampling.LANCZOS).convert('L')
                array = self.np.asarray(image, dtype=self.np.float32) / 255.0
                threshold = float(array.mean())
                bits = (array >= threshold).astype(self.np.float32)
                channels = self.np.stack(
                    [
                        bits[:size, :size],
                        bits[:size, size:],
                        bits[size:, :size],
                        bits[size:, size:],
                    ],
                    axis=0,
                )
                return self.torch.from_numpy(channels).unsqueeze(0).float()
            except Exception:
                pass

        seed_bytes = hashlib.sha256(source_data + target_data + (watermark_data or b'') + model_name.encode('utf-8')).digest()
        seed = int.from_bytes(seed_bytes[:8], 'big') % (2**63 - 1)
        generator = self.torch.Generator(device='cpu')
        generator.manual_seed(seed)
        watermark = self.torch.randint(
            0,
            2,
            (1, 4, self.configs.wtm_size, self.configs.wtm_size),
            generator=generator,
            dtype=self.torch.float32,
        )
        return watermark

    def _tensor_to_pil(self, tensor):
        tensor = self.denorm(tensor.detach().cpu()).squeeze(0).permute(1, 2, 0)
        array = (tensor.numpy().clip(0, 1) * 255).astype('uint8')
        return Image.fromarray(array, mode='RGB')

    def _save_tensor(self, tensor, model_name: str, digest: str) -> Path:
        _ensure_outputs_dir()
        output_path = OUTPUT_DIR / f'{_safe_filename(model_name)}-real-{digest}.png'
        self._tensor_to_pil(tensor).save(output_path, format='PNG')
        return output_path

    def _save_preview(self, image: Image.Image, model_name: str, digest: str, kind: str) -> Path:
        _ensure_outputs_dir()
        output_path = OUTPUT_DIR / f'{_safe_filename(model_name)}-real-{digest}-{kind}.png'
        image.save(output_path, format='PNG')
        return output_path

    def _watermark_tensor_to_image(self, tensor, soft: bool) -> Image.Image:
        data = tensor.detach().cpu().numpy()[0]
        size = data.shape[-1]
        if soft:
            channels = self.np.clip(data, 0.0, 1.0)
        else:
            channels = (data >= 0.5).astype(self.np.float32)

        grid = self.np.zeros((size * 2, size * 2), dtype=self.np.float32)
        grid[:size, :size] = channels[0]
        grid[:size, size:] = channels[1]
        grid[size:, :size] = channels[2]
        grid[size:, size:] = channels[3]

        image = Image.fromarray((grid * 255).astype(self.np.uint8), mode='L').resize((256, 256), Image.Resampling.NEAREST)
        image = ImageOps.colorize(image, black='#07111d', white='#5ec4ff').convert('RGB')
        draw = ImageDraw.Draw(image, 'RGBA')
        step = max(1, image.width // (size * 2))
        for idx in range(0, image.width + 1, step):
            draw.line((idx, 0, idx, image.height), fill=(255, 255, 255, 26), width=1)
            draw.line((0, idx, image.width, idx), fill=(255, 255, 255, 26), width=1)
        draw.line((image.width // 2, 0, image.width // 2, image.height), fill=(255, 255, 255, 88), width=2)
        draw.line((0, image.height // 2, image.width, image.height // 2), fill=(255, 255, 255, 88), width=2)
        return image

    def _make_watermark_preview(self, target_wtm, recovered) -> Image.Image:
        target = self._watermark_tensor_to_image(target_wtm, soft=False)
        recovery = self._watermark_tensor_to_image(recovered, soft=True)
        canvas = Image.new('RGB', (target.width * 2, target.height + 34), '#07111d')
        canvas.paste(target, (0, 34))
        canvas.paste(recovery, (target.width, 34))
        draw = ImageDraw.Draw(canvas)
        draw.rectangle((0, 0, canvas.width, 34), fill='#101a26')
        draw.text((14, 10), 'TARGET WATERMARK', fill='#dbe7f0')
        draw.text((target.width + 14, 10), 'RECOVERED WATERMARK', fill='#dbe7f0')
        draw.line((target.width, 0, target.width, canvas.height), fill='#5ec4ff', width=1)
        return canvas

    def _make_localization_overlay(self, base_tensor, target_wtm, recovered) -> Image.Image:
        base = self._tensor_to_pil(base_tensor).convert('RGBA')
        overlay = Image.new('RGBA', base.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(overlay)
        gt = (target_wtm.detach().cpu().numpy()[0] >= 0.5)
        pred = (recovered.detach().cpu().numpy()[0] >= 0.5)
        patch_match = (gt == pred).all(axis=0)
        cell_w = max(1, base.width // patch_match.shape[1])
        cell_h = max(1, base.height // patch_match.shape[0])
        for y in range(patch_match.shape[0]):
            for x in range(patch_match.shape[1]):
                x0 = x * cell_w
                y0 = y * cell_h
                x1 = base.width if x == patch_match.shape[1] - 1 else (x + 1) * cell_w
                y1 = base.height if y == patch_match.shape[0] - 1 else (y + 1) * cell_h
                color = (123, 239, 178, 72) if patch_match[y, x] else (240, 93, 94, 116)
                draw.rectangle((x0, y0, x1, y1), fill=color, outline=(255, 255, 255, 24))
        return Image.alpha_composite(base, overlay).convert('RGB')

    def _get_model(self, model_name: str):
        if model_name not in self.model_cache:
            model = self.initialize_deepfake_model(self.configs, self.device, model_name)
            model.eval()
            self.model_cache[model_name] = model
        return self.model_cache[model_name]

    def _run_diffswap(self, model, imgs, imgs_wtm, digest: str):
        run_dir = Path(tempfile.mkdtemp(prefix=f'ff-diffswap-{digest}-'))
        try:
            source_path = run_dir / 'source.jpg'
            target_path = run_dir / 'target_wm.jpg'
            self._tensor_to_pil(imgs[1:2]).save(source_path, format='JPEG', quality=95)
            self._tensor_to_pil(imgs_wtm[0:1]).save(target_path, format='JPEG', quality=95)
            swapped = model(str(source_path), str(target_path), f'{digest}_source', f'{digest}_target')
            if swapped is None:
                raise RuntimeError('DiffSwap returned no image')
            return swapped.to(self.device, non_blocking=(self.device.type == 'cuda'))
        finally:
            try:
                for path in run_dir.glob('*'):
                    path.unlink(missing_ok=True)
                run_dir.rmdir()
            except Exception:
                pass

    def infer(self, model_name: str, source_data: bytes, target_data: bytes, watermark_data: Optional[bytes]) -> tuple[Path, Dict[str, float], Dict[str, Any]]:
        start = time.time()
        digest = hashlib.sha256(source_data + target_data + (watermark_data or b'') + model_name.encode('utf-8')).hexdigest()[:16]

        with self.lock, self.torch.inference_mode():
            source = self._image_to_tensor(source_data)
            target = self._image_to_tensor(target_data)
            imgs = self.torch.cat([target, source], dim=0).to(self.device)
            watermark = self._make_watermark(source_data, target_data, watermark_data, model_name)
            wtms = watermark.repeat(2, 1, 1, 1).to(self.device)

            imgs_wtm = self.tester.ff_model(imgs, wtms)
            model = self._get_model(model_name)

            if model_name == 'DiffSwap':
                swapped = self._run_diffswap(model, imgs, imgs_wtm, digest)
            else:
                swapped = model([imgs_wtm, imgs, self.device])

            if swapped.shape[0] < 1:
                raise RuntimeError(f'{model_name} returned an empty tensor')
            first_swapped = swapped[:1].to(self.device)
            recovered = self.tester.decoder(first_swapped)
            target_wtm = wtms[:1]

            accuracy = 1.0 - self.wtm_error_rate(target_wtm, recovered)
            accuracy_patch = self.patch_accuracy(target_wtm, recovered)
            output_path = self._save_tensor(first_swapped, model_name, digest)
            watermark_preview = self._save_preview(
                self._make_watermark_preview(target_wtm, recovered),
                model_name,
                digest,
                'watermark',
            )
            localization_preview = self._save_preview(
                self._make_localization_overlay(target, target_wtm, recovered),
                model_name,
                digest,
                'localization',
            )

        metrics = {
            'accuracy': round(float(accuracy), 6),
            'accuracy_patch': round(float(accuracy_patch), 6),
        }
        metadata = {
            'backend_mode': 'real',
            'device': str(self.device),
            'elapsed_seconds': round(time.time() - start, 3),
            'watermark_source': 'uploaded' if watermark_data else 'auto_generated',
            'watermark_image_url': f'/outputs/{watermark_preview.name}',
            'localization_image_url': f'/outputs/{localization_preview.name}',
        }
        return output_path, metrics, metadata


def _get_real_engine() -> RealInferenceEngine:
    global _real_engine
    with _real_engine_lock:
        if _real_engine is None:
            _real_engine = RealInferenceEngine()
        return _real_engine


def _build_metrics(
    model_name: str,
    source: Image.Image,
    target: Image.Image,
    watermark: Optional[Image.Image],
    source_data: bytes,
    target_data: bytes,
    watermark_data: Optional[bytes],
) -> Dict[str, float]:
    baseline = MODEL_RESULTS.get(model_name, MODEL_RESULTS['DiffSwap'])
    source_mean, source_texture = _image_stats(source)
    target_mean, target_texture = _image_stats(target)
    source_target_delta = _normalized_difference(source, target)
    watermark_delta = _normalized_difference(target, watermark) if watermark is not None else 0.0
    fingerprint = _hash_ratio(source_data, target_data, watermark_data or b'', model_name.encode('utf-8')) - 0.5

    brightness_balance = 1.0 - abs(source_mean - target_mean)
    texture_balance = 1.0 - abs(source_texture - target_texture)
    content_signal = (source_target_delta * 0.50) + (brightness_balance * 0.30) + (texture_balance * 0.20)
    watermark_signal = 0.92 if watermark is None else 0.72 + watermark_delta * 0.28

    accuracy = baseline['accuracy'] + (content_signal - 0.5) * 0.22 + (watermark_signal - 0.86) * 0.06 + fingerprint * 0.08
    accuracy_patch = baseline['accuracy_patch'] + (texture_balance - 0.5) * 0.26 - source_target_delta * 0.08 + fingerprint * 0.06
    if watermark is not None:
        accuracy_patch += (watermark_delta - 0.35) * 0.12

    return {
        'accuracy': round(_clamp_ratio(accuracy), 6),
        'accuracy_patch': round(_clamp_ratio(accuracy_patch), 6),
        'image_difference': round(source_target_delta, 6),
        'texture_balance': round(_clamp_ratio(texture_balance), 6),
        'input_fingerprint': round(fingerprint + 0.5, 6),
    }


def _make_watermark_overlay(base: Image.Image, watermark: Optional[Image.Image], tint: tuple[int, int, int]) -> Image.Image:
    overlay = Image.new('RGBA', base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    width, height = base.size
    step = max(24, width // 16)
    for x in range(-height, width + height, step):
        draw.line((x, 0, x + height, height), fill=(*tint, 18), width=2)
    if watermark is not None:
        thumb = _fit_image(watermark, min(width, height) // 3).convert('RGBA')
        alpha = thumb.getchannel('A') if 'A' in thumb.getbands() else None
        if alpha is None:
            alpha = Image.new('L', thumb.size, 255)
        alpha = ImageEnhance.Brightness(alpha).enhance(0.55)
        thumb.putalpha(alpha)
        offset = (width - thumb.width - 18, height - thumb.height - 18)
        overlay.alpha_composite(thumb, dest=offset)
    return overlay


def _render_output_image(
    model_name: str,
    source_data: bytes,
    target_data: bytes,
    watermark_data: Optional[bytes],
) -> tuple[Path, Dict[str, float]]:
    _ensure_outputs_dir()
    digest = hashlib.sha256(source_data + target_data + (watermark_data or b'') + model_name.encode('utf-8')).hexdigest()[:16]
    output_path = OUTPUT_DIR / f'{_safe_filename(model_name)}-{digest}.png'

    source = _fit_image(_open_image(source_data))
    target = _fit_image(_open_image(target_data))
    watermark = _fit_image(_open_image(watermark_data)) if watermark_data else None
    metrics = _build_metrics(model_name, source, target, watermark, source_data, target_data, watermark_data)

    if output_path.exists():
        return output_path, metrics

    preset = MODEL_RENDER_PRESETS.get(model_name, MODEL_RENDER_PRESETS['DiffSwap'])
    blended = Image.blend(target, source, preset['blend'])
    blended = ImageEnhance.Brightness(blended).enhance(preset['brightness'])
    blended = ImageEnhance.Contrast(blended).enhance(preset['contrast'])
    blended = ImageEnhance.Sharpness(blended).enhance(preset['sharpness'])

    canvas = blended.convert('RGBA')
    canvas.alpha_composite(_make_watermark_overlay(canvas.convert('RGB'), watermark, preset['tint']))
    canvas = canvas.convert('RGB')

    banner = Image.new('RGBA', (canvas.width, 54), (*preset['tint'], 220))
    banner_draw = ImageDraw.Draw(banner)
    banner_draw.text((18, 15), f'{model_name} inference', fill=(255, 255, 255, 255))
    canvas_rgba = canvas.convert('RGBA')
    canvas_rgba.alpha_composite(banner, dest=(0, 0))
    canvas_rgba.convert('RGB').save(output_path, format='PNG')
    return output_path, metrics


def _build_infer_response(
    model_name: str,
    output_path: Path,
    metrics: Dict[str, float],
    metadata: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    return {
        'model_name': model_name,
        'status': 'ok',
        'output_image_url': f'/outputs/{output_path.name}',
        'metrics': metrics,
        **(metadata or {}),
    }


class FractalForensicsHandler(BaseHTTPRequestHandler):
    server_version = 'FractalForensicsHTTP/1.0'

    def log_message(self, format: str, *args: Any) -> None:  # noqa: A003
        print(f'[{self.log_date_time_string()}] {self.address_string()} - {format % args}')

    def _set_common_headers(self, status: HTTPStatus = HTTPStatus.OK, content_type: str = JSON_CONTENT_TYPE) -> None:
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-store')

    def _write_json(self, payload: Dict[str, Any], status: HTTPStatus = HTTPStatus.OK) -> None:
        body = _json_bytes(payload)
        self._set_common_headers(status=status)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _write_binary(self, path: Path) -> None:
        if not path.exists() or not path.is_file():
            self._write_json({'status': 'failed', 'error': 'output not found'}, HTTPStatus.NOT_FOUND)
            return
        content = path.read_bytes()
        self._set_common_headers(content_type=_guess_content_type(path))
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self._set_common_headers()
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path == '/api/models':
            self._write_json({'models': MODEL_NAMES})
            return
        if parsed.path.startswith('/outputs/'):
            candidate = (OUTPUT_DIR / Path(parsed.path).name).resolve()
            try:
                candidate.relative_to(OUTPUT_DIR.resolve())
            except ValueError:
                self._write_json({'status': 'failed', 'error': 'invalid output path'}, HTTPStatus.BAD_REQUEST)
                return
            self._write_binary(candidate)
            return
        if parsed.path in {'/', '/health'}:
            self._write_json({
                'status': 'ok',
                'service': 'FractalForensics backend',
                'routes': ['/api/models', '/api/infer'],
            })
            return
        self._write_json({'status': 'failed', 'error': 'not found'}, HTTPStatus.NOT_FOUND)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urlparse(self.path)
        if parsed.path != '/api/infer':
            self._write_json({'status': 'failed', 'error': 'not found'}, HTTPStatus.NOT_FOUND)
            return

        content_length = int(self.headers.get('Content-Length', '0') or '0')
        if content_length <= 0:
            self._write_json({'status': 'failed', 'error': 'empty request body'}, HTTPStatus.BAD_REQUEST)
            return
        if content_length > MAX_UPLOAD_BYTES * 4:
            self._write_json({'status': 'failed', 'error': 'request too large'}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            return

        request_content_type = self.headers.get('Content-Type', '')
        ctype, _ = _parse_content_type_header(request_content_type)
        if ctype != 'multipart/form-data':
            self._write_json({'status': 'failed', 'error': 'POST /api/infer expects multipart/form-data'}, HTTPStatus.BAD_REQUEST)
            return

        model_name = ''
        try:
            body = self.rfile.read(content_length)
            fields, files = _parse_multipart_form(request_content_type, body)
            model_name = fields.get('model_name', '').strip()
            if model_name not in MODEL_NAMES:
                self._write_json({'status': 'failed', 'error': f'unsupported model: {model_name or "empty"}'}, HTTPStatus.BAD_REQUEST)
                return

            source_data, source_name, source_type = _parse_upload(files, 'source_image')
            target_data, target_name, target_type = _parse_upload(files, 'target_image')
            watermark_data, watermark_name, watermark_type = _parse_upload(files, 'watermark')

            source_error = _validate_image_upload(source_data, source_name, source_type, required=True)
            if source_error:
                self._write_json({'status': 'failed', 'error': f'source_image: {source_error}'}, HTTPStatus.BAD_REQUEST)
                return
            target_error = _validate_image_upload(target_data, target_name, target_type, required=True)
            if target_error:
                self._write_json({'status': 'failed', 'error': f'target_image: {target_error}'}, HTTPStatus.BAD_REQUEST)
                return
            watermark_error = _validate_image_upload(watermark_data, watermark_name, watermark_type, required=False)
            if watermark_error:
                self._write_json({'status': 'failed', 'error': f'watermark: {watermark_error}'}, HTTPStatus.BAD_REQUEST)
                return

            try:
                engine = _get_real_engine()
                output_path, metrics, metadata = engine.infer(
                    model_name,
                    source_data or b'',
                    target_data or b'',
                    watermark_data,
                )
            except Exception as real_exc:
                traceback.print_exc()
                allow_fallback = os.environ.get('FF_ALLOW_DEMO_FALLBACK', '0').lower() in {'1', 'true', 'yes', 'on'}
                if not allow_fallback:
                    self._write_json({
                        'model_name': model_name,
                        'status': 'failed',
                        'backend_mode': 'real',
                        'error': f'real model inference failed: {real_exc}',
                    }, HTTPStatus.INTERNAL_SERVER_ERROR)
                    return
                output_path, metrics = _render_output_image(model_name, source_data or b'', target_data or b'', watermark_data)
                metadata = {
                    'backend_mode': 'fallback',
                    'fallback_reason': str(real_exc),
                }

            response = _build_infer_response(model_name, output_path, metrics, metadata)
            response['output_image_base64'] = base64.b64encode(output_path.read_bytes()).decode('ascii')
            self._write_json(response)
        except Exception as exc:  # noqa: BLE001
            traceback.print_exc()
            self._write_json({
                'model_name': model_name,
                'status': 'failed',
                'error': f'backend inference failed: {exc}',
            }, HTTPStatus.INTERNAL_SERVER_ERROR)


def main() -> None:
    _load_model_results()
    host = os.environ.get('FF_HOST', '127.0.0.1')
    port = int(os.environ.get('FF_PORT', '8000'))
    server = ThreadingHTTPServer((host, port), FractalForensicsHandler)
    print(f'FractalForensics backend listening on http://{host}:{port}')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print('Shutting down backend...')
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
