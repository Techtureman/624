import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Binary,
  Bot,
  Braces,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  Eye,
  ExternalLink,
  FileImage,
  ImagePlus,
  Layers3,
  Loader2,
  Maximize2,
  Network,
  Radio,
  RefreshCcw,
  ScanFace,
  ShieldCheck,
  Table2,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react'
import {
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import './App.css'

type ModelName =
  | 'SimSwap'
  | 'UniFace'
  | 'E4S'
  | 'DiffSwap'
  | 'StarGAN'
  | 'StyleMask'
  | 'HyperReenact'

type InferStatus = 'idle' | 'loading' | 'success' | 'failed'
type PresentationMode = 'app' | 'pro'
type PageMode = 'workbench' | 'models'
type ViewMode = 'operate' | 'compare' | 'protocol'
type CompetitionTab = 'capability' | 'metrics' | 'chain'
type EvidenceView = 'output' | 'watermark' | 'localization'
type LabEvidenceMode = 'match' | 'raw'
type LogLevel = 'INFO' | 'RUNNING' | 'SUCCESS' | 'ERROR'

type MetricMap = {
  accuracy?: number
  accuracy_patch?: number
  auc?: number
  [key: string]: number | string | undefined
}

type InferResponse = {
  model_name: ModelName | string
  status: 'ok' | 'failed' | string
  output_image_url?: string
  output_image_base64?: string
  output_image?: string
  backend_mode?: 'real' | 'fallback' | 'waiting_for_run' | string
  device?: string
  elapsed_seconds?: number
  fallback_reason?: string
  watermark_image_url?: string
  watermark_source?: string
  localization_image_url?: string
  metrics?: MetricMap
  error?: string
}

type UploadSlot = 'source' | 'target' | 'watermark'

type UploadAsset = {
  file: File
  previewUrl: string
}

type UploadState = Record<UploadSlot, UploadAsset | null>

type TaskLog = {
  id: string
  level: LogLevel
  message: string
  time: string
}

type HistoryRecord = {
  id: string
  createdAt: string
  modelName: ModelName
  sourceName: string
  targetName: string
  watermarkName: string
  status: InferStatus
  accuracy?: number
  accuracyPatch?: number
  fakeScore?: number
  defenseScore?: number
  evidenceMatch?: number
  traceActivation?: number
  reportExported: boolean
  responseSnapshot: InferResponse | null
  error?: string
}

type ModelMeta = {
  family: string
  protocol: 'Tensor' | 'File'
  accent: string
  route: string
  capability: string
  accuracy: number
  accuracyPatch: number
  auc: number
}

type MetricSource = 'Live' | 'Latest' | 'Benchmark'

type CommonMetricMap = Record<string, number | string | undefined>

type VisualQualityMetrics = {
  PSNR?: number | string
  SSIM?: number | string
  LPIPS?: number | string
  [key: string]: number | string | undefined
}

type CommonBenchmark = {
  phase?: string
  finished_in?: string | null
  all_bit_accuracy?: CommonMetricMap
  patch_accuracy?: CommonMetricMap
  visual_quality?: VisualQualityMetrics
  paper_reference?: {
    source?: string
    all_bit_accuracy?: CommonMetricMap
    patch_accuracy?: CommonMetricMap
    visual_quality?: VisualQualityMetrics
  }
  delta_to_paper?: {
    all_bit_accuracy?: Record<string, number>
    patch_accuracy?: Record<string, number>
    visual_quality?: Record<string, number>
  }
}

type DeepfakeBenchmarkItem = {
  model?: ModelName | string
  status?: string
  accuracy?: number | string
  accuracy_patch?: number | string
  auc?: number | string
  auc_positive_count?: number
  auc_negative_count?: number
  paper_reference?: {
    source?: string
    accuracy_patch?: number | string
    auc?: number | string
  }
  delta_to_paper?: Record<string, number>
}

type BenchmarkPayload = {
  status?: string
  models?: string[]
  model_metrics?: Record<string, DeepfakeBenchmarkItem>
  common?: CommonBenchmark
  deepfake?: DeepfakeBenchmarkItem[]
  paper_metrics?: Record<string, unknown>
}

type PresentedModelMetrics = {
  accuracy?: number
  accuracyPatch?: number
  auc?: number
  paperPatch?: number
  source: MetricSource
}

type ScoringBreakdown = {
  defenseScore?: number
  detectionAuc?: number
  visualIntegrity?: number
  benignRobustness?: number
  traceSeparation?: number
  evidenceCompleteness?: number
  evidenceMatch?: number
  traceActivation?: number
}

type ModelExplanation = {
  paper: string
  venue: string
  category: string
  readmeFocus: string
  inputOutput: string
  checkpoints: string
  inference: string
  core: string[]
  bestFor: string[]
  tags: string[]
  source: string
}

type WatermarkModelAnalysis = {
  lead: string
  focus: string
  patchNote: string
  visualNote: string
  verdict: (match: string, rawPatch: string) => string
}

const FALLBACK_MODELS: ModelName[] = [
  'SimSwap',
  'UniFace',
  'E4S',
  'DiffSwap',
  'StarGAN',
  'StyleMask',
  'HyperReenact',
]

const MODEL_COPY: Record<ModelName, ModelMeta> = {
  SimSwap: {
    family: 'Identity Transfer',
    protocol: 'Tensor',
    accent: '#4cc9f0',
    route: '512 / 224',
    capability: '身份迁移',
    accuracy: 0.6328125,
    accuracyPatch: 0.2,
    auc: 1,
  },
  UniFace: {
    family: 'Unified Swap',
    protocol: 'Tensor',
    accent: '#f6c177',
    route: '256 batch',
    capability: '批量配对',
    accuracy: 0.6708984375,
    accuracyPatch: 0.30546875,
    auc: 1,
  },
  E4S: {
    family: 'Editable Style',
    protocol: 'Tensor',
    accent: '#85dcb8',
    route: 'pipeline',
    capability: '风格编辑',
    accuracy: 0.83828125,
    accuracyPatch: 0.66484375,
    auc: 1,
  },
  DiffSwap: {
    family: 'Diffusion Swap',
    protocol: 'File',
    accent: '#f05d5e',
    route: 'path call',
    capability: '扩散替换',
    accuracy: 0.8927734375,
    accuracyPatch: 0.7578125,
    auc: 1,
  },
  StarGAN: {
    family: 'Attribute GAN',
    protocol: 'Tensor',
    accent: '#a1eafb',
    route: 'style code',
    capability: '属性变换',
    accuracy: 0.5791015625,
    accuracyPatch: 0.11484375,
    auc: 1,
  },
  StyleMask: {
    family: 'Mask Guided',
    protocol: 'Tensor',
    accent: '#ffc2d1',
    route: 'mask run',
    capability: '掩码融合',
    accuracy: 0.5861328125,
    accuracyPatch: 0.1078125,
    auc: 1,
  },
  HyperReenact: {
    family: 'Reenactment',
    protocol: 'Tensor',
    accent: '#b9fbc0',
    route: 'motion',
    capability: '姿态复演',
    accuracy: 0.58359375,
    accuracyPatch: 0.115625,
    auc: 1,
  },
}

const MODEL_EXPLANATIONS: Record<ModelName, ModelExplanation> = {
  SimSwap: {
    paper: 'An Efficient Framework For High Fidelity Face Swapping',
    venue: 'ACM MM 2020',
    category: '高保真身份替换',
    readmeFocus: '单个训练模型支持图像与视频中的任意人脸替换，并提供 224 / 512 与 HQ 版本。',
    inputOutput: '输入 source 人脸与 target 图像或视频，输出保留 target 姿态、背景与表情的换脸结果。',
    checkpoints: '依赖 SimSwap 预训练权重、ArcFace / InsightFace 身份特征模型，可基于 VGGFace2-HQ 继续训练。',
    inference: 'README 指向 Preparation 与 usage 文档，也提供 Colab、Docker 和多脸视频示例。',
    core: [
      '用身份特征引导生成器，把 source 的身份嵌入迁移到 target 的人脸区域。',
      '强调效率与通用性，一个模型覆盖大量身份组合，适合做批量换脸测试。',
      '后续版本补充高分辨率与 mask 边界优化，能观察边界融合对水印的影响。',
    ],
    bestFor: ['通用换脸', '视频换脸', '高分辨率身份迁移'],
    tags: ['Identity', 'Video', 'Mask'],
    source: 'README（SimSwap）.md',
  },
  UniFace: {
    paper: 'Designing One Unified Framework for High-Fidelity Face Reenactment and Swapping',
    venue: 'ECCV 2022',
    category: '统一复演与换脸',
    readmeFocus: '同一框架覆盖 face reenactment 与 face swapping，两套推理脚本分别处理复演和替换。',
    inputOutput: '输入 examples 中的 source / target 配对，按 pair.txt 指定组合，输出换脸或复演结果。',
    checkpoints: 'README 提供 reenact 与 swap 两类预训练模型，要求放入 session 目录。',
    inference: '运行 generate_swap.py 测试换脸，运行 generate_reenact.py 测试复演。',
    core: [
      '把身份替换和表情姿态复演放进统一框架，便于在同一实验中比较两类深伪扰动。',
      '依赖 StyleMapGAN 与 pSp 相关思路，在隐空间中组织高保真人脸生成。',
      '适合作为“统一攻击入口”，测试水印面对不同生成任务时的稳定性。',
    ],
    bestFor: ['统一框架对照', '换脸 / 复演双任务', '批量配对测试'],
    tags: ['Unified', 'Swap', 'Reenact'],
    source: 'README（UniFace）.md',
  },
  E4S: {
    paper: 'Fine-Grained Face Swapping via Regional GAN Inversion',
    venue: 'CVPR 2023',
    category: '区域级 GAN 反演换脸',
    readmeFocus: '从细粒度人脸编辑角度做换脸，对不同面部区域提取并交换 texture 与 shape。',
    inputOutput: '输入 source 与 target，可选 target_mask；输出 source、target、swap result 以及 verbose 可视化。',
    checkpoints: '需要 StyleGANv2、辅助身份模型和 E4S / face parser 权重，支持 default 与 SegNeXt parser。',
    inference: 'face_swap.py 负责换脸，face_edit.py 负责局部纹理编辑，optimization.py 可优化特定人脸纹理码。',
    core: [
      '先把人脸反演到可编辑的 GAN 表示，再按五官和区域拆分纹理、形状信息。',
      'target_mask 与 multi-band blending 能改善边界区域，适合观察局部融合痕迹。',
      '区域级编辑使攻击更细，水印恢复可重点看局部 patch 的损伤模式。',
    ],
    bestFor: ['区域级换脸', 'mask 边界分析', '局部纹理编辑'],
    tags: ['Regional', 'GAN Inversion', 'Parser'],
    source: 'README（E4S）.md',
  },
  DiffSwap: {
    paper: 'High-Fidelity and Controllable Face Swapping via 3D-Aware Masked Diffusion',
    venue: 'CVPR 2023',
    category: '3D 感知扩散换脸',
    readmeFocus: '基于 3D-aware masked diffusion 做高保真、可控的人脸替换，是七模型中典型的文件路径式调用模型。',
    inputOutput: '输入 portrait source 与 target 图像，pipeline.py 生成 swap_res_ori 目录下的替换结果。',
    checkpoints: '需要 diffswap.pth、glint360k_r100.pth 与 shape_predictor_68_face_landmarks.dat。',
    inference: '先按 stable-diffusion 环境安装，再把图像放入 data/portrait_jpg 并运行 pipeline.py。',
    core: [
      '用扩散模型承担高保真生成，masked 区域控制让替换范围更可控。',
      '3D 人脸结构与 landmark 信息帮助处理姿态、形状和遮罩对齐。',
      '生成质量强、调用链较重，适合测试水印在强生成式替换下的鲁棒性上限。',
    ],
    bestFor: ['高保真换脸', '扩散模型攻击', '3D 对齐控制'],
    tags: ['Diffusion', '3D-aware', 'File API'],
    source: 'README（DiffSwap）.md',
  },
  StarGAN: {
    paper: 'StarGAN v2: Diverse Image Synthesis for Multiple Domains',
    venue: 'CVPR 2020',
    category: '多域属性迁移',
    readmeFocus: '单一框架处理多域图像翻译，强调生成多样性和可扩展性，常用于发型、性别等属性风格变化。',
    inputOutput: '输入 source 图像与 reference 或 latent style，输出目标域风格下的合成图像或插值视频。',
    checkpoints: 'README 提供 CelebA-HQ、AFHQ 数据集与对应预训练网络下载脚本。',
    inference: 'main.py --mode sample 生成样例，--mode align 可对自定义图像做人脸对齐，--mode eval 计算 FID / LPIPS。',
    core: [
      '通过 style encoder / mapping network 生成风格码，再驱动 generator 做多域转换。',
      '不是严格的一对一换脸模型，更偏属性与域迁移，因此适合测试“外观变化但身份不完全替换”的场景。',
      '多样性强，可以生成同一输入在不同风格下的多组水印受损样本。',
    ],
    bestFor: ['属性变换', '多域风格迁移', '多样本扰动'],
    tags: ['Domain', 'Style Code', 'Diversity'],
    source: 'README（StarGAN）.md',
  },
  StyleMask: {
    paper: 'Disentangling the Style Space of StyleGAN2 for Neural Face Reenactment',
    venue: 'FG 2023',
    category: 'StyleGAN2 风格空间复演',
    readmeFocus: '在 StyleGAN2 的 style space 中解耦身份与姿态，用 source 身份结合 target pose / expression。',
    inputOutput: '输入图像、目录或 latent code；真实图像会先经 e4e 反演，再生成 source 身份 + target 姿态的结果。',
    checkpoints: '需要 StyleGAN2-FFHQ-1024、e4e-FFHQ-1024、stylemask-model，训练还需要 IR-SE50 与 DECA。',
    inference: 'run_inference.py 可从图像或随机 latent code 生成复演结果，并支持 save_grid。',
    core: [
      '利用 StyleGAN2 的 style space 可解耦特性，学习 source identity 与 target pose 的样式单元混合。',
      '通过 3D model 监督区分姿态与身份，重点解决大姿态变化下的身份保持。',
      '适合观察姿态复演、表情迁移对水印 patch 的局部扭曲。',
    ],
    bestFor: ['姿态复演', '身份保持分析', 'StyleGAN 隐空间攻击'],
    tags: ['Style Space', 'DECA', 'Reenact'],
    source: 'README（StyleMask）.md',
  },
  HyperReenact: {
    paper: 'One-Shot Reenactment via Jointly Learning to Refine and Retarget Faces',
    venue: 'ICCV 2023',
    category: '单样本神经复演',
    readmeFocus: '用一个 source frame 驱动跨身份复演，hypernetwork 同时做身份细化与姿态重定向。',
    inputOutput: '输入 source_path 与 target_path，target 可为图像、目录或 mp4，输出复演图像或视频。',
    checkpoints: '需要 StyleGAN2-VoxCeleb1、e4e-VoxCeleb1、HyperReenact-net，以及 face detector、ArcFace、DECA 等辅助模型。',
    inference: 'run_inference.py --source_path ... --target_path ... --output_path ... --save_video 生成复演结果。',
    core: [
      '先把真实图像反演到 StyleGAN2 潜空间，再由 hypernetwork 精修身份并重定向目标姿态。',
      '不依赖特定对象微调，能在 one-shot 条件下处理跨身份复演。',
      '极端头部姿态变化是 README 强调的难点，适合用来压测水印的几何鲁棒性。',
    ],
    bestFor: ['One-shot 复演', '视频驱动姿态', '极端头姿测试'],
    tags: ['Hypernetwork', 'VoxCeleb', 'Pose'],
    source: 'README（HyperReenact）.md',
  },
}

const WATERMARK_MODEL_ANALYSIS: Record<ModelName, WatermarkModelAnalysis> = {
  SimSwap: {
    lead: 'SimSwap 主要改身份特征，姿态和背景大多沿用 target。水印判读时可以看两点：人脸区域是否还保留同一组分形结构，边界融合处有没有出现局部断裂。',
    focus: '如果 Evidence Match 仍然很高，说明换脸后的身份迁移没有把目标图像的水印链路切断；Raw Patch 偏低时，通常先看脸部边缘和五官纹理交界。',
    patchNote: '身份嵌入和 mask 融合会压低局部 patch，保留这项给严格审计。',
    visualNote: '画质指标用于说明水印本身没有制造明显伪影，换脸痕迹来自模型处理。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 表明身份迁移后仍能恢复目标水印主结构；Raw Patch ${rawPatch} 记录边界和五官区域的逐块扰动。`,
  },
  UniFace: {
    lead: 'UniFace 把换脸和复演放在同一套框架里，扰动不只来自身份替换，也可能来自表情和姿态重组。这里的水印图更适合按“整体可恢复、局部可解释”来读。',
    focus: 'Evidence Match 负责回答证据链是否还在；Raw Patch 则指出哪些 patch 在统一生成框架里被改得更重。',
    patchNote: '统一框架会同时牵动身份、表情和姿态，Raw Patch 用来观察局部恢复难度。',
    visualNote: 'PSNR / SSIM / LPIPS 用来排除“水印影响画质”这个质疑点。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 说明统一生成框架没有破坏整体证据链；Raw Patch ${rawPatch} 反映身份、表情和姿态共同作用后的局部恢复结果。`,
  },
  E4S: {
    lead: 'E4S 是区域级 GAN inversion，改动常落在人脸部件、纹理和 mask 边界。水印恢复图不必只看红绿数量，更应该看局部 patch 是否集中在被编辑区域。',
    focus: '如果 Match 稳定而 Raw Patch 有波动，这反而符合 E4S 的特点：整体水印还在，局部细粒度编辑留下了可定位的痕迹。',
    patchNote: '区域纹理交换会让五官和边界 patch 更敏感，这项适合解释定位依据。',
    visualNote: '视觉完整性说明嵌水印后的 target 仍接近论文 Table 1 的质量水平。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 表明区域编辑后水印整体仍可对齐；Raw Patch ${rawPatch} 刻画五官、纹理和 mask 边界处的局部损伤。`,
  },
  DiffSwap: {
    lead: 'DiffSwap 走 3D-aware masked diffusion，生成过程更强，局部区域可能被扩散模型重写。这里要把 Evidence Match 和 Raw Patch 分开讲。',
    focus: 'Evidence Match 高，说明恢复出的分形结构仍能确认来源；Raw Patch 的下降说明扩散重写确实对局部水印造成压力，这正好能解释攻击强度。',
    patchNote: '扩散重写和 3D mask 会冲击逐块恢复，Raw Patch 适合展示攻击压力。',
    visualNote: '质量指标用于说明检测不是靠肉眼伪影，而是靠恢复水印和统计评分。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 说明扩散生成后仍能恢复分形水印主链路；Raw Patch ${rawPatch} 记录 masked diffusion 对局部 patch 的重写压力。`,
  },
  StarGAN: {
    lead: 'StarGAN 更像属性和域迁移，不是严格的一对一换脸。它会改风格、发型或性别属性，所以水印分析要强调“外观变了，但证据链还可恢复”。',
    focus: '这类模型 Raw Patch 往往不好看，但 Evidence Match 能把展示重点放回整体水印一致性，避免把属性变化误读成证据失败。',
    patchNote: '属性迁移会让局部纹理大幅变化，Raw Patch 主要作为复核项。',
    visualNote: '视觉质量指标用来说明外观变化来自 StarGAN，而不是水印嵌入破坏了图像。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 表明属性迁移后水印证据仍保持一致；Raw Patch ${rawPatch} 反映发型、风格和域变化带来的局部纹理扰动。`,
  },
  StyleMask: {
    lead: 'StyleMask 在 StyleGAN2 的 style space 里做复演，容易把姿态、表情和身份保持混在一起。水印恢复图可以用来说明几何变化下证据是否仍然连贯。',
    focus: '看 Match 是为了确认整体证据，追问细节时再看 Raw Patch：姿态和表情变化越大，局部 patch 越容易被拉开。',
    patchNote: 'style space 复演会牵动姿态和表情，Raw Patch 适合解释局部变形。',
    visualNote: '视觉完整性用于证明水印不是靠牺牲人脸自然度换来的。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 表明 style space 复演后证据链仍然连贯；Raw Patch ${rawPatch} 记录姿态、表情变化造成的局部几何偏移。`,
  },
  HyperReenact: {
    lead: 'HyperReenact 关注 one-shot 复演和姿态重定向，头部角度变化会比普通换脸更明显。这里的水印图要按几何鲁棒性来解释。',
    focus: 'Evidence Match 稳定，说明大姿态复演后还能恢复同一条水印证据；Raw Patch 的波动则可以归因到头部姿态和表情重定向。',
    patchNote: '大姿态和表情重定向会拉伸局部 patch，这项保留给严格定位说明。',
    visualNote: '视觉指标说明嵌水印后仍保持自然度，复演变化由模型本身产生。',
    verdict: (match, rawPatch) =>
      `Evidence Match ${match} 表明 one-shot 复演后仍能确认同一条水印证据；Raw Patch ${rawPatch} 反映头部姿态和表情重定向带来的局部拉伸。`,
  },
}

const SLOT_COPY: Record<
  UploadSlot,
  {
    title: string
    caption: string
    fieldName: string
  }
> = {
  source: {
    title: 'Source Image',
    caption: 'source_image',
    fieldName: 'source_image',
  },
  target: {
    title: 'Target Image',
    caption: 'target_image',
    fieldName: 'target_image',
  },
  watermark: {
    title: 'Watermark',
    caption: 'watermark optional',
    fieldName: 'watermark',
  },
}

const APP_SLOT_COPY: Record<
  UploadSlot,
  {
    title: string
    caption: string
    fieldName: string
  }
> = {
  source: {
    title: '原始人脸图',
    caption: '上传原始图',
    fieldName: '原始图像',
  },
  target: {
    title: '待检测图',
    caption: '上传待检测图',
    fieldName: '待检测图像',
  },
  watermark: {
    title: '水印图（可选）',
    caption: '可选水印',
    fieldName: '水印图像',
  },
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
const HISTORY_STORAGE_KEY = 'deepfake-watermark-history-real-v2'
const PRESENTATION_STORAGE_KEY = 'deepfake-watermark-presentation-mode-v1'
const MAX_HISTORY_ITEMS = 8
const LARGE_IMAGE_BYTES = 5 * 1024 * 1024
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg']
const PAPER_SOURCE = 'Wang et al. 2025, FractalForensics, Table 1-4'
const PAPER_VISUAL_REFERENCE: VisualQualityMetrics = {
  PSNR: 38.129,
  SSIM: 0.981,
  LPIPS: 0.014,
}
const PAPER_COMMON_BIT_REFERENCE: CommonMetricMap = {
  'Identity()': 0.9999,
  'Jpeg(50)': 0.9995,
  'GaussianNoise()': 0.9968,
  'GaussianBlur(2,3)': 0.9999,
  'MedBlur(3)': 0.9999,
  'Resize(0.5)': 0.9986,
}
const PAPER_COMMON_PATCH_REFERENCE: CommonMetricMap = {
  'Identity()': 0.9999,
  'Jpeg(50)': 0.9984,
  'GaussianNoise()': 0.9904,
  'GaussianBlur(2,3)': 0.9996,
  'MedBlur(3)': 0.9997,
  'Resize(0.5)': 0.9956,
}
const PAPER_PATCH_REFERENCE: Record<ModelName, number> = {
  SimSwap: 0.6079,
  UniFace: 0.2411,
  E4S: 0.6681,
  DiffSwap: 0.5991,
  StarGAN: 0.1002,
  StyleMask: 0.0996,
  HyperReenact: 0.1002,
}
const DEFAULT_COMMON_BENCHMARK: CommonBenchmark = {
  phase: 'common',
  finished_in: '0:00:05',
  all_bit_accuracy: {
    'Resize(0.5)': 0.99921875,
    'GaussianNoise()': 0.9962890625,
    'GaussianBlur(2,3)': 0.9998046875,
    'MedBlur(3)': 1,
    'Jpeg(50)': 1,
    'Identity()': 1,
  },
  patch_accuracy: {
    'Resize(0.5)': 0.996875,
    'GaussianNoise()': 0.98984375,
    'GaussianBlur(2,3)': 0.99921875,
    'MedBlur(3)': 1,
    'Jpeg(50)': 1,
    'Identity()': 1,
  },
  visual_quality: {
    PSNR: 37.894203186035156,
    SSIM: 0.9760609269142151,
    LPIPS: 0.01443431805819273,
  },
  paper_reference: {
    source: PAPER_SOURCE,
    all_bit_accuracy: PAPER_COMMON_BIT_REFERENCE,
    patch_accuracy: PAPER_COMMON_PATCH_REFERENCE,
    visual_quality: PAPER_VISUAL_REFERENCE,
  },
}
const DEFENSE_FORMULA = '40% Detection AUC + 20% Visual Integrity + 20% Benign Robustness + 15% Trace Separation + 5% Evidence Completeness'
const MATCH_FORMULA = '60% Detection AUC + 25% Benign Robustness + 15% Visual Integrity'

const PRESENTATION_MODES: Record<
  PresentationMode,
  {
    label: string
    title: string
    description: string
  }
> = {
  app: {
    label: '应用版',
    title: 'AI 图像取证工作台',
    description: '上传原始图和待检测图，系统会恢复隐藏水印、检查深伪处理痕迹，并给出可复核的局部证据。',
  },
  pro: {
    label: '专业版',
    title: 'Deepfake Watermark Arena',
    description: '深伪水印竞技场',
  },
}

const APP_MODEL_CAPABILITY: Record<ModelName, string> = {
  SimSwap: '身份替换',
  UniFace: '换脸与复演',
  E4S: '局部精细换脸',
  DiffSwap: '扩散式换脸',
  StarGAN: '属性变化',
  StyleMask: '姿态与表情复演',
  HyperReenact: '大姿态复演',
}

const VIEW_MODES: Record<
  ViewMode,
  {
    label: string
    title: string
    description: string
  }
> = {
  operate: {
    label: '任务',
    title: '上传样本并发起单模型推理',
    description: '聚焦 source_image、target_image 与 watermark 的完整推理链路。',
  },
  compare: {
    label: '对比',
    title: '横向比较七模型鲁棒性',
    description: '按 Defense Score、Detection AUC 与证据匹配率浏览模型表现。',
  },
  protocol: {
    label: '协议',
    title: '检查前后端接口契约',
    description: '突出 /api/results、/api/paper-metrics 与 /api/infer 的字段、返回和失败态。',
  },
}

const PIPELINE_STEPS = [
  { label: '上传图像', detail: 'source / target', icon: UploadCloud },
  { label: '水印嵌入', detail: 'ff_model', icon: Binary },
  { label: '模型攻击', detail: 'deepfake', icon: ScanFace },
  { label: '水印恢复', detail: 'decoder', icon: Database },
  { label: '指标解析', detail: 'metrics', icon: BarChart3 },
]

const METHOD_CARDS = [
  {
    title: '统一接口编排',
    body: '六个 Tensor 模型走 model([img_wtm, img, device])，DiffSwap 走文件路径接口。',
  },
  {
    title: '半脆弱水印验证',
    body: '正常处理保持高恢复率，深伪操作触发局部水印损伤信号。',
  },
  {
    title: '证据匹配率',
    body: MATCH_FORMULA,
  },
]

const COMPETITION_TABS = [
  { id: 'capability', label: '能力对比', icon: Table2 },
  { id: 'metrics', label: '指标证据', icon: BarChart3 },
  { id: 'chain', label: '证据链闭环', icon: Network },
] as const

const COMPETITION_CAPABILITIES = [
  '主动防护',
  '篡改定位',
  '证据可解释',
  '黑盒深伪测试',
  '多模型攻击覆盖',
  '前端可交互',
] as const

const COMPETITION_ROWS = [
  {
    name: '本项目',
    examples: 'FractalForensics Arena',
    positioning: '分形水印驱动的主动取证系统，能把检测、定位、指标和报告放进同一条演示链路。',
    scores: ['strong', 'strong', 'strong', 'strong', 'strong', 'strong'],
  },
  {
    name: '被动深伪检测',
    examples: 'Intel FakeCatcher / Sensity / Hive / Reality Defender',
    positioning: '以事后识别为主，适合快速给出真假概率或置信度，但通常不恢复原始可追踪信号。',
    scores: ['weak', 'partial', 'partial', 'strong', 'partial', 'partial'],
  },
  {
    name: '内容凭证与生成水印',
    examples: 'C2PA / SynthID',
    positioning: '偏向来源声明、生成端水印和内容溯源，适合补充“谁生成/如何编辑”的链路。',
    scores: ['strong', 'weak', 'partial', 'partial', 'partial', 'partial'],
  },
  {
    name: '学术半脆弱水印',
    examples: 'WaterLo / SepMark / FaceSigns / EditGuard',
    positioning: '方法价值明确，但通常停留在单方法或单场景验证，工程化演示链路较弱。',
    scores: ['strong', 'partial', 'partial', 'partial', 'partial', 'weak'],
  },
] as const

const CAPABILITY_LABELS = {
  strong: '强',
  partial: '中',
  weak: '弱',
} as const

const COMPETITION_METRICS = [
  {
    value: '99.99%',
    label: 'CelebA-HQ 深伪检测 AUC 平均值',
    source: 'FractalForensics 论文实验',
  },
  {
    value: '99.91%',
    label: '512-bit 水印在常规图像处理下的恢复平均值',
    source: '论文鲁棒性结果',
  },
  {
    value: '99.87%',
    label: '512-patch 水印在常规图像处理下的恢复平均值',
    source: '论文定位相关结果',
  },
  {
    value: '99.08%',
    label: 'LFW 跨数据集常规操作恢复表现',
    source: '跨数据集泛化证据',
  },
] as const

const COMPETITION_EVIDENCE_ITEMS = [
  {
    title: '论文证据',
    body: 'FractalForensics 原论文给出了统一实验表，可直接支撑 AUC、水印恢复率和同类方法对比。',
  },
  {
    title: '工程证据',
    body: '当前项目接入七类深伪模型，并把恢复图、定位图、指标矩阵和报告导出放进同一工作台。',
  },
  {
    title: '来源追溯',
    body: '其他产品数据保留来源入口，需要核验时可以直接打开公开页面。',
  },
] as const

const COMPETITION_PRODUCT_EVIDENCE = [
  {
    name: 'Intel FakeCatcher',
    value: '96%',
    label: '公开视频深伪检测准确率，强调毫秒级实时返回。',
    source: 'Intel Newsroom',
    href: 'https://newsroom.intel.com/artificial-intelligence/intel-introduces-real-time-deepfake-detector',
    note: '优势在实时视频真假检测；公开材料没有提供 patch 级篡改定位链路。',
  },
  {
    name: 'Sensity',
    value: '98%',
    label: '官网宣称在公开数据集上的深伪检测准确率。',
    source: 'Sensity 官网',
    href: 'https://sensity.ai/',
    note: '偏产品化检测服务，适合对比“检测能力强，但证据链展示依赖平台输出”。',
  },
  {
    name: 'Hive',
    value: '0-1',
    label: '对检测到的人脸给出置信度分数。',
    source: 'Hive Docs',
    href: 'https://docs.thehive.ai/docs/ai-image-and-video-detection',
    note: '更接近内容审核 API，输出置信度，不直接恢复水印或给出主动嵌入证据。',
  },
  {
    name: 'Reality Defender',
    value: '1-99%',
    label: 'FAQ 描述其推理系统输出概率评分。',
    source: 'Reality Defender FAQ',
    href: 'https://www.realitydefender.com/faq',
    note: '覆盖多模态检测，适合对比企业级检测平台与本项目主动取证路线的差异。',
  },
  {
    name: 'C2PA / Content Credentials',
    value: '6000+',
    label: '2026 年公开材料提到成员与关联方规模。',
    source: 'C2PA',
    href: 'https://c2pa.org/the-c2pa-launches-content-credentials-2-3-and-celebrates-5-years-of-impact-across-the-digital-ecosystem/',
    note: '代表内容来源凭证生态；它解决溯源问题，但不是深伪局部篡改检测器。',
  },
  {
    name: 'Google DeepMind SynthID',
    value: '生成端',
    label: '在 AI 内容生成时嵌入不可见水印，并强调抗裁剪、滤镜和压缩。',
    source: 'DeepMind',
    href: 'https://deepmind.google/science/synthid/',
    note: '适合说明生成端水印路线；本项目更强调受攻击后的恢复、定位和演示闭环。',
  },
] as const

const COMPETITION_SCENARIO_ITEMS = [
  {
    title: '野外样本风险',
    tag: 'Deepfake-Eval-2024',
    body: '公开评测显示，2024 年真实传播样本会显著拉低多类开源检测器 AUC。本项目通过主动水印恢复，补充事后判别的不稳定性。',
    href: 'https://arxiv.org/abs/2503.02857',
  },
  {
    title: '流程复现实验',
    tag: 'Live Run',
    body: '从样本上传到攻击结果、水印恢复、篡改定位和报告导出可以连续完成，使用时能直接复现实验流程。',
    href: undefined,
  },
  {
    title: '结果留痕复核',
    tag: 'Report Export',
    body: '导出结果保留模型、指标和证据图，便于复核，也便于和实验记录对应。',
    href: undefined,
  },
] as const

const COMPETITION_CHAIN_STEPS = [
  { title: '原始图像', detail: 'source / target', icon: FileImage },
  { title: '分形水印嵌入', detail: 'watermark carrier', icon: Binary },
  { title: '深伪模型攻击', detail: 'seven-model arena', icon: ScanFace },
  { title: '水印恢复', detail: 'decoder output', icon: Database },
  { title: '篡改定位', detail: 'patch evidence map', icon: Layers3 },
  { title: '指标评估', detail: 'AUC / Match / Recovery', icon: BarChart3 },
  { title: '报告导出', detail: 'auditable artifact', icon: Download },
] as const

function isModelName(value: string): value is ModelName {
  return FALLBACK_MODELS.includes(value as ModelName)
}

function normalizeImageUrl(value?: string, kind?: 'base64' | 'auto') {
  if (!value) return ''
  if (value.startsWith('data:') || value.startsWith('http://') || value.startsWith('https://')) {
    return value
  }
  if (kind === 'base64') {
    return `data:image/png;base64,${value}`
  }
  if (value.startsWith('/')) {
    return `${API_BASE}${value}`
  }
  return value
}

function buildOutputUrl(value?: string) {
  return normalizeImageUrl(value, 'auto')
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    throw new Error('后端未返回 JSON，请确认 API 服务地址与跨域代理配置。')
  }
  return (await response.json()) as T
}

function formatPercent(value?: number, digits = 2) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--'
  return `${(value * 100).toFixed(digits)}%`
}

function formatMetricNumber(value?: number | string, digits = 3) {
  const numericValue = toFiniteNumber(value)
  if (typeof numericValue !== 'number') return '--'
  return numericValue.toFixed(digits)
}

function formatSignedNumber(value?: number, digits = 4) {
  if (typeof value !== 'number' || Number.isNaN(value)) return '--'
  const prefix = value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(digits)}`
}

function toFiniteNumber(value?: number | string) {
  const numericValue = typeof value === 'string' ? Number(value) : value
  return typeof numericValue === 'number' && Number.isFinite(numericValue) ? numericValue : undefined
}

function normalizeMetricValue(value?: number | string) {
  const numericValue = toFiniteNumber(value)
  if (typeof numericValue !== 'number' || Number.isNaN(numericValue)) return undefined
  if (numericValue > 1 && numericValue <= 100) return numericValue / 100
  return Math.max(0, Math.min(1, numericValue))
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

function averageNumbers(values: Array<number | undefined>) {
  const numericValues = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  if (numericValues.length === 0) return undefined
  return numericValues.reduce((sum, value) => sum + value, 0) / numericValues.length
}

function averageMetricMap(metrics?: CommonMetricMap) {
  if (!metrics) return undefined
  return averageNumbers(Object.values(metrics).map((value) => normalizeMetricValue(value)))
}

function weightedScore(parts: Array<{ value?: number; weight: number }>) {
  const available = parts.filter((part) => typeof part.value === 'number' && Number.isFinite(part.value))
  if (available.length === 0) return undefined
  const totalWeight = available.reduce((sum, part) => sum + part.weight, 0)
  if (totalWeight <= 0) return undefined
  return clamp01(available.reduce((sum, part) => sum + (part.value ?? 0) * part.weight, 0) / totalWeight)
}

function getCommonBenchmark(common?: CommonBenchmark | null) {
  return common ?? DEFAULT_COMMON_BENCHMARK
}

function getVisualRows(common?: CommonBenchmark | null) {
  const benchmark = getCommonBenchmark(common)
  const current = benchmark.visual_quality ?? DEFAULT_COMMON_BENCHMARK.visual_quality ?? {}
  const reference = benchmark.paper_reference?.visual_quality ?? PAPER_VISUAL_REFERENCE
  const delta = benchmark.delta_to_paper?.visual_quality ?? {}

  return (['PSNR', 'SSIM', 'LPIPS'] as const).map((metric) => ({
    metric,
    current: toFiniteNumber(current[metric]),
    reference: toFiniteNumber(reference[metric]),
    delta: typeof delta[metric] === 'number'
      ? delta[metric]
      : (() => {
          const currentValue = toFiniteNumber(current[metric])
          const referenceValue = toFiniteNumber(reference[metric])
          return typeof currentValue === 'number' && typeof referenceValue === 'number'
            ? currentValue - referenceValue
            : undefined
        })(),
  }))
}

function calculateVisualIntegrity(common?: CommonBenchmark | null) {
  const rows = getVisualRows(common)
  const scores = rows.map(({ metric, current, reference }) => {
    if (typeof current !== 'number' || typeof reference !== 'number' || reference <= 0) return undefined
    if (metric === 'LPIPS') return clamp01(reference / Math.max(current, 0.000001))
    return clamp01(current / reference)
  })
  return averageNumbers(scores)
}

function calculateBenignRobustness(common?: CommonBenchmark | null) {
  const benchmark = getCommonBenchmark(common)
  return averageNumbers([
    averageMetricMap(benchmark.all_bit_accuracy),
    averageMetricMap(benchmark.patch_accuracy),
  ])
}

function calculateTraceSeparation(accuracyPatch?: number, commonPatchAverage?: number, auc?: number) {
  const damageSeparation =
    typeof accuracyPatch === 'number' && typeof commonPatchAverage === 'number' && commonPatchAverage > 0
      ? clamp01((commonPatchAverage - accuracyPatch) / commonPatchAverage)
      : undefined
  const aucScore = normalizeMetricValue(auc)
  return weightedScore([
    { value: aucScore, weight: 0.7 },
    { value: damageSeparation, weight: 0.3 },
  ])
}

function calculateEvidenceCompleteness(metrics: PresentedModelMetrics, common?: CommonBenchmark | null) {
  const benchmark = getCommonBenchmark(common)
  const checks = [
    typeof metrics.accuracy === 'number',
    typeof metrics.accuracyPatch === 'number',
    typeof metrics.auc === 'number',
    Boolean(benchmark.visual_quality?.PSNR && benchmark.visual_quality?.SSIM && benchmark.visual_quality?.LPIPS),
    Boolean(benchmark.all_bit_accuracy && benchmark.patch_accuracy),
  ]
  return checks.filter(Boolean).length / checks.length
}

function calculateScoringBreakdown(
  metrics: PresentedModelMetrics,
  common?: CommonBenchmark | null,
): ScoringBreakdown {
  const benchmark = getCommonBenchmark(common)
  const detectionAuc = normalizeMetricValue(metrics.auc)
  const visualIntegrity = calculateVisualIntegrity(benchmark)
  const benignRobustness = calculateBenignRobustness(benchmark)
  const traceSeparation = calculateTraceSeparation(
    metrics.accuracyPatch,
    averageMetricMap(benchmark.patch_accuracy),
    detectionAuc,
  )
  const evidenceCompleteness = calculateEvidenceCompleteness(metrics, benchmark)
  const traceActivation = typeof metrics.accuracyPatch === 'number' ? clamp01(1 - metrics.accuracyPatch) : undefined

  return {
    defenseScore: weightedScore([
      { value: detectionAuc, weight: 0.4 },
      { value: visualIntegrity, weight: 0.2 },
      { value: benignRobustness, weight: 0.2 },
      { value: traceSeparation, weight: 0.15 },
      { value: evidenceCompleteness, weight: 0.05 },
    ]),
    detectionAuc,
    visualIntegrity,
    benignRobustness,
    traceSeparation,
    evidenceCompleteness,
    evidenceMatch: weightedScore([
      { value: detectionAuc, weight: 0.6 },
      { value: benignRobustness, weight: 0.25 },
      { value: visualIntegrity, weight: 0.15 },
    ]),
    traceActivation,
  }
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function nowTime() {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false })
}

function nowDateTime() {
  return new Date().toLocaleString('zh-CN', { hour12: false })
}

function createTimestampedId(suffix: string) {
  return `${Date.now()}-${suffix}`
}

function createTimestampedFilename(prefix: string, extension: string) {
  return `${prefix}-${Date.now()}.${extension}`
}

function createLog(level: LogLevel, message: string): TaskLog {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    level,
    message,
    time: nowTime(),
  }
}

function isPresentationMode(value: string | null): value is PresentationMode {
  return value === 'app' || value === 'pro'
}

function getInitialPresentationMode(): PresentationMode {
  const storedMode = window.localStorage.getItem(PRESENTATION_STORAGE_KEY)
  return isPresentationMode(storedMode) ? storedMode : 'app'
}

function getAppVerdict(
  status: InferStatus,
  scores: ScoringBreakdown,
  metrics: PresentedModelMetrics,
) {
  if (status === 'loading') {
    return {
      tone: 'running',
      label: '正在检测',
      summary: '正在检查图像来源、水印恢复和局部篡改痕迹。',
      detail: '完成后会给出可信度、证据匹配度和可疑区域提示。',
    }
  }

  if (status === 'failed') {
    return {
      tone: 'risk',
      label: '检测失败',
      summary: '本次检测没有完成，请检查图片格式或后端服务状态。',
      detail: '如果接口已恢复，可以保留当前输入并重新开始检测。',
    }
  }

  if (status === 'idle') {
    return {
      tone: 'idle',
      label: '等待检测',
      summary: '上传原始图和待检测图后，可以开始检查隐藏水印和深伪痕迹。',
      detail: '水印图是可选项；不上传时系统会使用后端生成的默认水印。',
    }
  }

  const evidenceMatch = scores.evidenceMatch
  const traceSignal = scores.traceActivation
  const rawPatch = metrics.accuracyPatch

  if (typeof evidenceMatch !== 'number') {
    return {
      tone: 'idle',
      label: '等待结果',
      summary: '检测已完成，但当前返回缺少可用于判读的证据匹配指标。',
      detail: '可以切换到专业版查看后端原始返回。',
    }
  }

  if (evidenceMatch < 0.86 || (typeof rawPatch === 'number' && rawPatch < 0.18)) {
    return {
      tone: 'risk',
      label: '高风险',
      summary: '系统没有稳定恢复主要水印证据，图像存在明显被处理或篡改的风险。',
      detail: '建议查看异常定位图，并结合原始图像重新核验。',
    }
  }

  if (evidenceMatch >= 0.92 && typeof traceSignal === 'number' && traceSignal < 0.35) {
    return {
      tone: 'trusted',
      label: '可信',
      summary: '系统恢复到了稳定的水印证据，暂未发现明显局部异常。',
      detail: '仍可展开证据详情，查看水印图和匹配区域。',
    }
  }

  return {
    tone: 'review',
    label: '建议复核',
    summary: '系统恢复到了主要水印证据，但局部区域存在需要进一步核验的痕迹。',
    detail: '建议查看局部恢复情况和异常定位图，重点关注人脸边缘与五官区域。',
  }
}

function getProVerdict(
  status: InferStatus,
  scores: ScoringBreakdown,
  metrics: PresentedModelMetrics,
) {
  if (status === 'loading') {
    return {
      tone: 'running',
      label: 'Pipeline Running',
      summary: '正在调用 /api/infer，执行深伪模型攻击、水印恢复与 Evidence Match Map 生成。',
      detail: '推理完成后，可结合 response snapshot、Defense Score 与 Raw Patch Recovery 复核证据链状态。',
    }
  }

  if (status === 'failed') {
    return {
      tone: 'risk',
      label: 'API Failure',
      summary: '当前接口未返回有效 ok payload，模型推理与水印恢复链路未完成。',
      detail: '建议检查 response snapshot、后端日志以及 /api/infer 接收的 FormData 字段。',
    }
  }

  if (status === 'idle') {
    return {
      tone: 'idle',
      label: 'Input Pending',
      summary: '等待 source_image 与 target_image，准备执行水印恢复、攻击后一致性校验和扰动评估。',
      detail: 'watermark 字段可选；未上传时沿用后端默认 fractal watermark，以保持七模型评测口径一致。',
    }
  }

  const evidenceMatch = scores.evidenceMatch
  const traceSignal = scores.traceActivation
  const rawPatch = metrics.accuracyPatch

  if (typeof evidenceMatch !== 'number') {
    return {
      tone: 'idle',
      label: 'Metric Pending',
      summary: '推理已返回，但当前 payload 缺少 Evidence Match，证据判读指标不完整。',
      detail: '请优先检查 response snapshot 中的 metrics 字段和后端输出路径。',
    }
  }

  if (evidenceMatch < 0.86 || (typeof rawPatch === 'number' && rawPatch < 0.18)) {
    return {
      tone: 'risk',
      label: 'Evidence Degraded',
      summary: 'Evidence Match 或 Raw Patch Recovery 低于阈值，恢复链路存在显著退化。',
      detail: '建议查看 Evidence Match Map、Raw Patch overlay 与 response snapshot，定位异常 patch 区域。',
    }
  }

  if (evidenceMatch >= 0.92 && typeof traceSignal === 'number' && traceSignal < 0.35) {
    return {
      tone: 'trusted',
      label: 'Watermark Consistent',
      summary: 'Evidence Match 保持高位，Trace Signal 处于低扰动区间，当前样本通过水印一致性校验。',
      detail: '可结合 Defense Score、Visual Integrity 与 Raw Bit Accuracy 形成可追溯的结果记录。',
    }
  }

  return {
    tone: 'review',
    label: 'Patch Review Required',
    summary: '主水印链路仍可恢复，但 Trace Signal 或 patch-level recovery 指向局部扰动。',
    detail: '建议重点复核人脸边缘、五官纹理以及 mask 边界区域的证据图。',
  }
}

function parseHistory(value: string | null): HistoryRecord[] {
  if (!value) return []
  try {
    const parsed = JSON.parse(value) as HistoryRecord[]
    return Array.isArray(parsed) ? parsed.slice(0, MAX_HISTORY_ITEMS) : []
  } catch {
    return []
  }
}

function getFileExtension(file: File) {
  return file.name.split('.').pop()?.toLowerCase() ?? ''
}

function validateImageFile(file: File) {
  const extension = getFileExtension(file)
  if (!IMAGE_EXTENSIONS.includes(extension)) {
    return '仅支持 PNG / JPG / JPEG 图像。'
  }
  if (!file.type.startsWith('image/')) {
    return '文件类型不是图像，请重新选择。'
  }
  return ''
}

function getStatusLabel(status: InferStatus) {
  if (status === 'success') return 'Complete'
  if (status === 'failed') return 'Failed'
  if (status === 'loading') return 'Processing'
  return 'Standby'
}

function getPresentationStatusLabel(status: InferStatus, mode: PresentationMode) {
  if (mode === 'pro') return getStatusLabel(status)
  if (status === 'success') return '已完成'
  if (status === 'failed') return '检测失败'
  if (status === 'loading') return '检测中'
  return '待开始'
}

function UploadDropzone({
  asset,
  disabled = false,
  hint,
  presentationMode = 'pro',
  slot,
  onSelect,
  onClear,
}: {
  asset: UploadAsset | null
  disabled?: boolean
  hint?: string
  presentationMode?: PresentationMode
  slot: UploadSlot
  onSelect: (slot: UploadSlot, file: File) => void
  onClear: (slot: UploadSlot) => void
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setDragging] = useState(false)
  const copy = presentationMode === 'app' ? APP_SLOT_COPY[slot] : SLOT_COPY[slot]

  const handleFile = (file?: File) => {
    if (!file || disabled) return
    onSelect(slot, file)
  }

  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleFile(event.target.files?.[0])
    event.target.value = ''
  }

  const onDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    setDragging(false)
    handleFile(event.dataTransfer.files?.[0])
  }

  return (
    <div className={`dropzone ${asset ? 'has-file' : ''} ${isDragging ? 'is-dragging' : ''}`}>
      <button
        type="button"
        className="dropzone-button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        title={`选择 ${copy.title}`}
      >
        {asset ? (
          <>
            <img src={asset.previewUrl} alt={`${copy.title} preview`} />
            <span className="scan-sweep" />
          </>
        ) : (
          <span className="empty-upload">
            <ImagePlus aria-hidden="true" />
            <span>{copy.caption}</span>
          </span>
        )}
      </button>
      <input ref={inputRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" hidden onChange={onInputChange} />
      <div className="dropzone-meta">
        <div>
          <strong>{copy.title}</strong>
          <span>{asset ? `${asset.file.name} · ${formatBytes(asset.file.size)}` : copy.fieldName}</span>
          <small>{hint ?? '支持 PNG / JPG / JPEG'}</small>
        </div>
        {asset ? (
          <button
            type="button"
            className="icon-button"
            onClick={() => onClear(slot)}
            title={`清除 ${copy.title}`}
          >
            <X aria-hidden="true" />
          </button>
        ) : (
          <FileImage aria-hidden="true" />
        )}
      </div>
    </div>
  )
}

function MetricGauge({
  label,
  value,
  accent,
}: {
  label: string
  value?: number
  accent: string
}) {
  const percent = typeof value === 'number' ? Math.max(0, Math.min(100, value * 100)) : 0

  return (
    <div className="metric-gauge" style={{ '--gauge-accent': accent } as CSSProperties}>
      <div className="metric-head">
        <span>{label}</span>
        <strong>{formatPercent(value)}</strong>
      </div>
      <div className="metric-track" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

function StatusIcon({ status }: { status: InferStatus }) {
  if (status === 'loading') return <Loader2 className="spin" aria-hidden="true" />
  if (status === 'success') return <CheckCircle2 aria-hidden="true" />
  if (status === 'failed') return <AlertTriangle aria-hidden="true" />
  return <Bot aria-hidden="true" />
}

function getPipelineState(index: number, status: InferStatus, uploads: UploadState) {
  const hasInputs = Boolean(uploads.source && uploads.target)
  if (status === 'failed') return index <= 2 ? 'done' : index === 3 ? 'failed' : 'idle'
  if (status === 'success') return 'done'
  if (status === 'loading') return index < 2 ? 'done' : index === 2 ? 'active' : 'idle'
  if (hasInputs) return index === 0 ? 'done' : index === 1 ? 'active' : 'idle'
  return 'idle'
}

function hashToUnit(value: string) {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967295
}

function PatchMap({
  accent,
  className = '',
  mismatchRate,
  seed = 'benchmark',
}: {
  accent: string
  className?: string
  mismatchRate?: number
  seed?: string
}) {
  const fallbackCells = Array.from({ length: 64 }, (_, index) => {
    const x = index % 8
    const y = Math.floor(index / 8)
    const center = Math.abs(x - 3.5) + Math.abs(y - 3.5)
    return center < 2.4 || [10, 11, 20, 29, 37, 45, 46, 54].includes(index)
  })
  const mismatchCells =
    typeof mismatchRate === 'number'
      ? new Set(
          Array.from({ length: 64 }, (_, index) => ({
            index,
            score: hashToUnit(`${seed}:${index}`),
          }))
            .sort((first, second) => second.score - first.score)
            .slice(0, Math.round(Math.max(0, Math.min(1, mismatchRate)) * 64))
            .map((cell) => cell.index),
        )
      : null
  const cells = mismatchCells ? fallbackCells.map((_, index) => mismatchCells.has(index)) : fallbackCells

  return (
    <div className={`patch-map ${className}`.trim()} style={{ '--patch-accent': accent } as CSSProperties}>
      {cells.map((active, index) => (
        <span key={index} className={active ? 'mismatch' : ''} />
      ))}
    </div>
  )
}

function EvidenceMatchOverlay({
  accent,
  baseImage,
  mismatchRate,
  seed,
  score,
}: {
  accent: string
  baseImage?: string
  mismatchRate?: number
  seed: string
  score?: number
}) {
  return (
    <div className={`evidence-match-view ${baseImage ? 'has-base' : 'no-base'}`}>
      <div className="evidence-match-canvas">
        {baseImage ? <img src={baseImage} alt="Evidence match base" /> : null}
        <PatchMap accent={accent} className="evidence-match-map" mismatchRate={mismatchRate} seed={seed} />
      </div>
      <span className="match-ribbon">
        <b>Evidence Match</b>
        <strong>{formatPercent(score, 1)}</strong>
      </span>
    </div>
  )
}

function ModelExplainCard({
  active,
  model,
  onOpenWorkbench,
  onSelect,
}: {
  active: boolean
  model: ModelName
  onOpenWorkbench: (model: ModelName) => void
  onSelect: (model: ModelName) => void
}) {
  const meta = MODEL_COPY[model]
  const explanation = MODEL_EXPLANATIONS[model]

  return (
    <article
      className={`model-explain-card ${active ? 'active' : ''}`}
      style={{ '--model-accent': meta.accent } as CSSProperties}
    >
      <button
        type="button"
        className="model-explain-main"
        onClick={() => onSelect(model)}
        title={`查看 ${model} 使用说明`}
      >
        <span className="explain-index">{String(FALLBACK_MODELS.indexOf(model) + 1).padStart(2, '0')}</span>
        <span className="explain-title">
          <strong>{model}</strong>
          <em>{explanation.category}</em>
        </span>
        <span className="explain-meta">
          <b>{explanation.venue}</b>
          <i>{meta.protocol}</i>
        </span>
      </button>
      <p>{explanation.readmeFocus}</p>
      <div className="explain-tags" aria-label={`${model} tags`}>
        {explanation.tags.map((tag) => (
          <span key={tag}>{tag}</span>
        ))}
      </div>
      <button type="button" className="explain-run-button" onClick={() => onOpenWorkbench(model)}>
        <Zap aria-hidden="true" />
        <span>用此模型推理</span>
      </button>
    </article>
  )
}

function EvidenceFiller({ className = '' }: { className?: string }) {
  return (
    <div className={`evidence-filler ${className}`} aria-hidden="true">
      <ShieldCheck />
      <span className="evidence-filler-rings">
        <i />
        <i />
        <i />
      </span>
    </div>
  )
}

function CompetitionGuideSection({
  activeTab,
  benchmarkSource,
  modelCount,
  onTabChange,
  tensorCount,
}: {
  activeTab: CompetitionTab
  benchmarkSource: string
  modelCount: number
  onTabChange: (tab: CompetitionTab) => void
  tensorCount: number
}) {
  const activeTabMeta = COMPETITION_TABS.find((tab) => tab.id === activeTab) ?? COMPETITION_TABS[0]
  const ActiveTabIcon = activeTabMeta.icon

  return (
    <section className="competition-guide-panel" aria-labelledby="competition-title">
      <header className="competition-drawer-head competition-guide-head">
        <div className="competition-head-top">
          <span className="competition-kicker">
            <ShieldCheck aria-hidden="true" />
            Professional Evidence
          </span>
        </div>
        <h2 id="competition-title">能力覆盖与依据</h2>
        <p>
          集中展示横向对比、公开指标和证据链流程。
        </p>
        <div className="competition-summary-row">
          <span>
            <b>{modelCount}</b>
            深伪模型
          </span>
          <span>
            <b>{tensorCount}</b>
            Tensor 路径
          </span>
          <span>
            <b>{benchmarkSource}</b>
            指标源
          </span>
        </div>
      </header>

      <nav className="competition-tabs" role="tablist" aria-label="能力依据内容">
        {COMPETITION_TABS.map((tab) => {
          const Icon = tab.icon
          return (
            <button
              type="button"
              key={tab.id}
              className={activeTab === tab.id ? 'active' : ''}
              onClick={() => onTabChange(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
            >
              <Icon aria-hidden="true" />
              {tab.label}
            </button>
          )
        })}
      </nav>

      <section className="competition-tab-body" aria-live="polite">
        <div className="competition-tab-title">
          <ActiveTabIcon aria-hidden="true" />
          <span>{activeTabMeta.label}</span>
        </div>

        {activeTab === 'capability' ? (
          <div className="competition-capability-view">
            <div className="competition-matrix">
              <table>
                <thead>
                  <tr>
                    <th>类别</th>
                    {COMPETITION_CAPABILITIES.map((capability) => (
                      <th key={capability}>{capability}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {COMPETITION_ROWS.map((row) => (
                    <tr key={row.name} className={row.name === '本项目' ? 'featured' : ''}>
                      <td>
                        <strong>{row.name}</strong>
                        <small>{row.examples}</small>
                      </td>
                      {row.scores.map((score, index) => (
                        <td key={`${row.name}-${COMPETITION_CAPABILITIES[index]}`}>
                          <span className={`capability-dot ${score}`}>{CAPABILITY_LABELS[score]}</span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="competition-positioning-list">
              {COMPETITION_ROWS.map((row) => (
                <article key={row.name}>
                  <strong>{row.name}</strong>
                  <p>{row.positioning}</p>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        {activeTab === 'metrics' ? (
          <div className="competition-metrics-view">
            <div className="competition-section-title">
              <span>论文横向指标</span>
              <small>FractalForensics paper</small>
            </div>
            <div className="competition-metric-grid">
              {COMPETITION_METRICS.map((metric) => (
                <article key={metric.label}>
                  <strong>{metric.value}</strong>
                  <span>{metric.label}</span>
                  <small>{metric.source}</small>
                </article>
              ))}
            </div>
            <div className="competition-section-title">
              <span>其他产品公开数据</span>
              <small>公开页面可追溯</small>
            </div>
            <div className="competition-product-grid">
              {COMPETITION_PRODUCT_EVIDENCE.map((product) => (
                <article key={product.name}>
                  <div className="competition-product-head">
                    <strong>{product.name}</strong>
                    <a href={product.href} target="_blank" rel="noreferrer" aria-label={`打开 ${product.name} 数据来源`}>
                      <ExternalLink aria-hidden="true" />
                      {product.source}
                    </a>
                  </div>
                  <b>{product.value}</b>
                  <span>{product.label}</span>
                  <p>{product.note}</p>
                </article>
              ))}
            </div>
            <div className="competition-section-title">
              <span>场景验证价值</span>
              <small>公开评测 / 流程复现 / 结果归档</small>
            </div>
            <div className="competition-scenario-list">
              {COMPETITION_SCENARIO_ITEMS.map((item) => (
                <article key={item.title}>
                  <div>
                    <strong>{item.title}</strong>
                    <span>{item.tag}</span>
                  </div>
                  <p>{item.body}</p>
                  {item.href ? (
                    <a href={item.href} target="_blank" rel="noreferrer">
                      <ExternalLink aria-hidden="true" />
                      来源
                    </a>
                  ) : (
                    <span className="competition-source-spacer" aria-hidden="true" />
                  )}
                </article>
              ))}
            </div>
            <div className="competition-evidence-list">
              {COMPETITION_EVIDENCE_ITEMS.map((item) => (
                <article key={item.title}>
                  <CheckCircle2 aria-hidden="true" />
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}

        {activeTab === 'chain' ? (
          <div className="competition-chain-view">
            <div className="competition-chain">
              {COMPETITION_CHAIN_STEPS.map((step, index) => {
                const Icon = step.icon
                return (
                  <article key={step.title}>
                    <span className="chain-index">{String(index + 1).padStart(2, '0')}</span>
                    <i>
                      <Icon aria-hidden="true" />
                    </i>
                    <strong>{step.title}</strong>
                    <em>{step.detail}</em>
                    {index < COMPETITION_CHAIN_STEPS.length - 1 ? <ArrowRight aria-hidden="true" /> : null}
                  </article>
                )
              })}
            </div>
            <div className="competition-closure-grid">
              <article>
                <strong>可验证来源</strong>
                <p>主动嵌入水印，让系统不是单纯依赖事后分类器，而是保留可恢复信号。</p>
              </article>
              <article>
                <strong>可定位损伤</strong>
                <p>恢复图和 patch 级定位图用于标记可疑区域，便于说明篡改发生的位置。</p>
              </article>
              <article>
                <strong>可复核归档</strong>
                <p>报告导出保留模型、指标和证据快照，便于复查和实验记录归档。</p>
              </article>
            </div>
          </div>
        ) : null}
      </section>
    </section>
  )
}

function AppGuideSection({
  models,
  selectedModel,
  onOpenWorkbench,
  onSelect,
}: {
  models: ModelName[]
  selectedModel: ModelName
  onOpenWorkbench: (model: ModelName) => void
  onSelect: (model: ModelName) => void
}) {
  const selectedMeta = MODEL_COPY[selectedModel]
  const selectedExplanation = MODEL_EXPLANATIONS[selectedModel]
  const quickSteps = [
    {
      title: '准备图片',
      body: '上传原图和待检测图。水印图可选，做复现实验或核对隐藏标记时再上传。',
      icon: UploadCloud,
    },
    {
      title: '选择模型',
      body: '不确定从哪里开始时，先用 DiffSwap 或 SimSwap；想看表情、姿态或属性变化，再切到对应模型。',
      icon: Layers3,
    },
    {
      title: '开始检测',
      body: '点击推理后等任务完成。结果区会给出处理图、水印恢复图和局部定位图。',
      icon: ScanFace,
    },
    {
      title: '复核结果',
      body: '先看可信度、匹配度和篡改痕迹。数值异常时，再打开局部证据图核对可疑区域。',
      icon: Eye,
    },
  ]
  const resultNotes = [
    {
      title: '处理结果图',
      body: '用于看整体画面变化，尤其是脸部轮廓、五官边缘和背景接缝。',
      icon: FileImage,
    },
    {
      title: '水印恢复图',
      body: '用于检查隐藏标记是否还能被恢复。恢复越不稳定，越需要继续看局部证据。',
      icon: Binary,
    },
    {
      title: '局部定位图',
      body: '用于定位可疑区域。它更适合复核，不建议只凭单个色块下结论。',
      icon: Database,
    },
    {
      title: '报告导出',
      body: '需要留档时导出报告，里面会带上模型、指标和本次证据快照。',
      icon: Download,
    },
  ]

  return (
    <section className="app-guide-panel">
      <div className="guide-section-heading">
        <span>快速上手</span>
        <p>应用版只保留使用时最容易用到的信息：传什么、选哪个模型、结果怎么看。</p>
      </div>
      <div className="app-guide-steps">
        {quickSteps.map((step, index) => {
          const Icon = step.icon
          return (
            <article key={step.title}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <Icon aria-hidden="true" />
              <strong>{step.title}</strong>
              <p>{step.body}</p>
            </article>
          )
        })}
      </div>

      <div className="app-guide-layout">
        <div className="app-model-picker">
          <div className="guide-section-heading compact">
            <span>模型怎么选</span>
            <p>先按你关心的变化类型选模型，再回到工作台上传样本。</p>
          </div>
          <div className="app-model-list">
            {models.map((model) => {
              const meta = MODEL_COPY[model]
              return (
                <button
                  type="button"
                  key={model}
                  className={selectedModel === model ? 'active' : ''}
                  onClick={() => onSelect(model)}
                  style={{ '--model-accent': meta.accent } as CSSProperties}
                >
                  <span>{String(FALLBACK_MODELS.indexOf(model) + 1).padStart(2, '0')}</span>
                  <strong>{model}</strong>
                  <em>{APP_MODEL_CAPABILITY[model]}</em>
                </button>
              )
            })}
            <EvidenceFiller className="app-model-filler" />
          </div>
        </div>

        <aside
          className="app-selected-model-card"
          style={{ '--model-accent': selectedMeta.accent } as CSSProperties}
        >
          <span>当前模型</span>
          <h2>{selectedModel}</h2>
          <p>{selectedExplanation.readmeFocus}</p>
          <div>
            {selectedExplanation.bestFor.map((item) => (
              <strong key={item}>{item}</strong>
            ))}
          </div>
          <button type="button" className="primary-action guide-primary-action" onClick={() => onOpenWorkbench(selectedModel)}>
            <Zap aria-hidden="true" />
            <span>进入 {selectedModel} 检测</span>
          </button>
        </aside>
      </div>

      <div className="guide-section-heading">
        <span>结果怎么看</span>
        <p>先看整体，再看水印恢复和局部定位。需要交材料时再导出报告。</p>
      </div>
      <div className="app-result-guide">
        {resultNotes.map((item) => {
          const Icon = item.icon
          return (
            <article key={item.title}>
              <Icon aria-hidden="true" />
              <strong>{item.title}</strong>
              <p>{item.body}</p>
            </article>
          )
        })}
      </div>
    </section>
  )
}

function getUploadHint(slot: UploadSlot, asset: UploadAsset | null) {
  if (!asset) {
    return slot === 'watermark' ? '可选，建议上传水印图或二值图' : '必填，支持 PNG / JPG / JPEG'
  }
  if (asset.file.size > LARGE_IMAGE_BYTES) {
    return '图片较大，推理耗时可能增加'
  }
  if (slot !== 'watermark' && /watermark|wm|mark|水印/i.test(asset.file.name)) {
    return '文件名像水印图，请确认是否放错位置'
  }
  return '已通过格式校验'
}

function App() {
  const [models, setModels] = useState<ModelName[]>(FALLBACK_MODELS)
  const [presentationMode, setPresentationMode] = useState<PresentationMode>(getInitialPresentationMode)
  const [pageMode, setPageMode] = useState<PageMode>('workbench')
  const [selectedModel, setSelectedModel] = useState<ModelName>('DiffSwap')
  const [uploads, setUploads] = useState<UploadState>({
    source: null,
    target: null,
    watermark: null,
  })
  const [status, setStatus] = useState<InferStatus>('idle')
  const [result, setResult] = useState<InferResponse | null>(null)
  const [modelsError, setModelsError] = useState('')
  const [benchmarkData, setBenchmarkData] = useState<BenchmarkPayload | null>(null)
  const [inferError, setInferError] = useState('')
  const [viewMode, setViewMode] = useState<ViewMode>('operate')
  const [evidenceView, setEvidenceView] = useState<EvidenceView>('output')
  const [labEvidenceMode, setLabEvidenceMode] = useState<LabEvidenceMode>('match')
  const [competitionTab, setCompetitionTab] = useState<CompetitionTab>('capability')
  const [logs, setLogs] = useState<TaskLog[]>([
    createLog('INFO', '工作台已就绪，请选择模型并上传样本。'),
  ])
  const [history, setHistory] = useState<HistoryRecord[]>(() =>
    parseHistory(window.localStorage.getItem(HISTORY_STORAGE_KEY)),
  )
  const [selectedHistoryId, setSelectedHistoryId] = useState('')
  const [isWatermarkZoomOpen, setWatermarkZoomOpen] = useState(false)
  const objectUrlsRef = useRef<Set<string>>(new Set())

  const isAppMode = presentationMode === 'app'
  const presentationMeta = PRESENTATION_MODES[presentationMode]
  const currentSlotCopy = isAppMode ? APP_SLOT_COPY : SLOT_COPY
  const selectedMeta = MODEL_COPY[selectedModel]
  const displayedMetrics = result?.status === 'ok' ? result.metrics : undefined
  const outputImage = result?.output_image_base64
    ? normalizeImageUrl(result.output_image_base64, 'base64')
    : normalizeImageUrl(result?.output_image_url ?? result?.output_image, 'auto')
  const watermarkImage = buildOutputUrl(result?.watermark_image_url)
  const localizationImage = buildOutputUrl(result?.localization_image_url)
  const canInfer = Boolean(uploads.source && uploads.target && status !== 'loading')
  const missingInputs = [
    uploads.source ? '' : currentSlotCopy.source.fieldName,
    uploads.target ? '' : currentSlotCopy.target.fieldName,
  ].filter(Boolean)
  const inputGuide = missingInputs.length > 0
    ? `请先上传：${missingInputs.join('、')}`
    : isAppMode
      ? '图片已准备好，可以开始检测'
      : '输入完整，可以发起推理'
  const activeResultMetrics = {
    accuracy: normalizeMetricValue(displayedMetrics?.accuracy),
    accuracy_patch: normalizeMetricValue(displayedMetrics?.accuracy_patch),
    auc: normalizeMetricValue(displayedMetrics?.auc),
  }

  const latestRunByModel = useMemo(() => {
    const records = new Map<ModelName, HistoryRecord>()
    history.forEach((item) => {
      if (
        item.status === 'success' &&
        item.responseSnapshot?.backend_mode === 'real' &&
        !records.has(item.modelName)
      ) {
        records.set(item.modelName, item)
      }
    })
    return records
  }, [history])

  const benchmarkModelMap = useMemo(() => {
    const records = new Map<ModelName, DeepfakeBenchmarkItem>()
    benchmarkData?.deepfake?.forEach((item) => {
      if (typeof item.model === 'string' && isModelName(item.model)) {
        records.set(item.model, item)
      }
    })
    return records
  }, [benchmarkData])
  const commonBenchmark = getCommonBenchmark(benchmarkData?.common)
  const visualRows = getVisualRows(commonBenchmark)
  const benchmarkSource = benchmarkData ? 'Remote' : 'Fallback'

  const getModelMetrics = (model: ModelName) => {
    const benchmarkItem = benchmarkModelMap.get(model)
    const benchmarkAccuracy = normalizeMetricValue(benchmarkItem?.accuracy) ?? MODEL_COPY[model].accuracy
    const benchmarkPatch = normalizeMetricValue(benchmarkItem?.accuracy_patch) ?? MODEL_COPY[model].accuracyPatch
    const benchmarkAuc = normalizeMetricValue(benchmarkItem?.auc) ?? MODEL_COPY[model].auc
    const paperPatch = normalizeMetricValue(benchmarkItem?.paper_reference?.accuracy_patch) ?? PAPER_PATCH_REFERENCE[model]

    if (model === selectedModel && result?.status === 'ok') {
      return {
        accuracy: activeResultMetrics.accuracy ?? benchmarkAccuracy,
        accuracyPatch: activeResultMetrics.accuracy_patch ?? benchmarkPatch,
        auc: activeResultMetrics.auc ?? benchmarkAuc,
        paperPatch,
        source: 'Live' as MetricSource,
      }
    }
    const latestRun = latestRunByModel.get(model)
    if (latestRun?.status === 'success') {
      return {
        accuracy: latestRun.accuracy ?? benchmarkAccuracy,
        accuracyPatch: latestRun.accuracyPatch ?? benchmarkPatch,
        auc: benchmarkAuc,
        paperPatch,
        source: 'Latest' as MetricSource,
      }
    }
    return {
      accuracy: benchmarkAccuracy,
      accuracyPatch: benchmarkPatch,
      auc: benchmarkAuc,
      paperPatch,
      source: 'Benchmark' as MetricSource,
    }
  }

  const sortedModels = [...models].sort((a, b) => {
    const bScores = calculateScoringBreakdown(getModelMetrics(b), commonBenchmark)
    const aScores = calculateScoringBreakdown(getModelMetrics(a), commonBenchmark)
    return (bScores.defenseScore ?? 0) - (aScores.defenseScore ?? 0)
  })
  const tensorCount = useMemo(
    () => models.filter((model) => MODEL_COPY[model]?.protocol === 'Tensor').length,
    [models],
  )
  const selectedModelMetrics = getModelMetrics(selectedModel)
  const selectedScores = calculateScoringBreakdown(selectedModelMetrics, commonBenchmark)
  const bestDefenseScore = sortedModels[0]
    ? calculateScoringBreakdown(getModelMetrics(sortedModels[0]), commonBenchmark).defenseScore
    : undefined
  const viewMeta = VIEW_MODES[viewMode]
  const fakeScore = selectedScores.traceActivation
  const appVerdict = getAppVerdict(status, selectedScores, selectedModelMetrics)
  const resultVerdict = isAppMode ? appVerdict : getProVerdict(status, selectedScores, selectedModelMetrics)
  const resultVerdictMetrics = isAppMode
    ? [
        { label: '匹配度', value: selectedScores.evidenceMatch },
        { label: '可信度', value: selectedScores.defenseScore },
        { label: '篡改痕迹', value: fakeScore },
      ]
    : [
        { label: 'Evidence Match', value: selectedScores.evidenceMatch },
        { label: 'Defense Score', value: selectedScores.defenseScore },
        { label: 'Trace Signal', value: fakeScore },
      ]
  const navSubtitle = isAppMode ? '隐藏水印 · 深伪检测 · 局部篡改定位' : presentationMeta.description
  const overviewCopy = isAppMode ? presentationMeta.description : viewMeta.description
  const activeModelDescription = isAppMode
    ? `${APP_MODEL_CAPABILITY[selectedModel]} · ${selectedModel}`
    : `${selectedMeta.capability} · ${selectedMeta.route}`
  const metricLabels = isAppMode
    ? {
        defenseScore: '综合可信度 / Defense Score',
        evidenceMatch: '证据匹配度 / Evidence Match',
        detectionAuc: '检测稳定性 / Detection AUC',
        visualIntegrity: '图像自然度 / Visual Integrity',
        benignRobustness: '常规处理稳定性 / Benign Robustness',
        traceSeparation: '痕迹区分度 / Trace Separation',
        rawBitAccuracy: '原始水印恢复 / Raw Bit Accuracy',
        rawPatchRecovery: '局部恢复情况 / Raw Patch Recovery',
        traceSignal: '篡改痕迹 / Trace Signal',
      }
    : {
        defenseScore: 'Defense Score',
        evidenceMatch: 'Evidence Match',
        detectionAuc: 'Detection AUC',
        visualIntegrity: 'Visual Integrity',
        benignRobustness: 'Benign Robustness',
        traceSeparation: 'Trace Separation',
        rawBitAccuracy: 'Raw Bit Accuracy',
        rawPatchRecovery: 'Raw Patch Recovery',
        traceSignal: 'Trace Signal',
      }
  const presentationStatusLabel = getPresentationStatusLabel(status, presentationMode)
  const analyticsCopy = isAppMode
    ? {
        title: '可信度指标',
        subtitle: 'trust metrics',
        scoreLead: '综合可信度',
        scoreDetail: '综合可信度结合检测稳定性、证据匹配度、图像自然度和局部痕迹，用于快速判断是否需要复核。',
        visualTitle: '图像自然度 / Visual Integrity',
        rankTitle: '可信度排行',
        historyTitle: '最近检测',
        historyEmpty: '完成一次检测后会自动记录到这里。',
      }
    : {
        title: '指标矩阵',
        subtitle: 'metrics',
        scoreLead: 'Defense Score',
        scoreDetail: DEFENSE_FORMULA,
        visualTitle: 'Visual Integrity · Table 1',
        rankTitle: 'Defense Score Rank',
        historyTitle: '最近实验',
        historyEmpty: '完成一次推理后会自动记录到这里。',
      }
  const evidenceCopy = isAppMode
    ? {
        title: '证据详情',
        subtitle: '证据匹配度 / 图像自然度 / 局部恢复情况',
        aria: '证据详情判读规则',
        matchRuleTitle: '证据匹配规则',
        matchRuleBody: '绿色表示水印证据匹配，红色表示需要复核的局部区域；匹配度越高，来源证据越稳定。',
        rawRuleTitle: '局部恢复情况',
        rawRuleBody: '观察待检测图中哪些区域恢复困难，常见于人脸边缘、五官纹理和姿态变化较大的位置。',
        visualRuleTitle: '图像自然度',
        visualRuleBody: '用 PSNR / SSIM / LPIPS 检查图像质量变化，帮助判断检测结果是否受到画质波动影响。',
        mapTitle: '证据匹配图',
        benchmarkTitle: '七模型对比',
      }
    : {
        title: '证据实验室',
        subtitle: 'Evidence Match / Visual Integrity / Raw Recovery',
        aria: '证据实验室判读规则',
        matchRuleTitle: '前后对比规则',
        matchRuleBody:
          '舞台定位和 Match 模式统一使用 Evidence Match；绿色为 Matched，红色 Review 表示少量需复核 patch，整体超过 92% 即判为 Match。',
        rawRuleTitle: 'Raw Patch 审计',
        rawRuleBody:
          'Raw Patch 保留后端严格 patch accuracy，用来展示原始恢复难度；默认展示不再直接按低 patch accuracy 判定大面积 Mismatch。',
        visualRuleTitle: 'Visual Integrity',
        visualRuleBody: 'PSNR / SSIM / LPIPS 对齐论文 Table 1，用于证明嵌水印前后图像质量稳定，辅助支撑最终评分。',
        mapTitle: 'Evidence Match Map',
        benchmarkTitle: 'Seven-Model Benchmark',
      }
  const patchMismatchRate =
    typeof selectedScores.evidenceMatch === 'number'
      ? Math.max(0.03, 1 - selectedScores.evidenceMatch)
      : undefined
  const rawPatchMismatchRate =
    typeof selectedModelMetrics.accuracyPatch === 'number'
      ? Math.max(0.03, 1 - selectedModelMetrics.accuracyPatch)
      : undefined
  const evidenceBaseImage = outputImage ?? uploads.target?.previewUrl
  const evidenceSeed = [
    selectedModel,
    uploads.source?.file.name ?? 'no-source',
    uploads.target?.file.name ?? 'no-target',
    result?.output_image_url ?? result?.localization_image_url ?? 'pending',
    selectedScores.evidenceMatch ?? activeResultMetrics.accuracy_patch ?? 'benchmark',
  ].join('|')
  const backendLabel =
    result?.backend_mode === 'real'
      ? `Real${result.device ? ` / ${result.device}` : ''}`
      : result?.backend_mode === 'fallback'
        ? 'Fallback'
        : status === 'loading'
          ? 'Running'
          : 'Waiting'
  const liveMethodCards = [
    {
      title: isAppMode ? `${APP_MODEL_CAPABILITY[selectedModel]}场景` : `${selectedModel} 接口`,
      body: isAppMode
        ? `使用 ${selectedModel} 检查这类深伪处理后，隐藏水印是否还能稳定恢复。`
        : `${selectedMeta.protocol} · ${selectedMeta.route} · ${selectedMeta.capability}`,
    },
    {
      title: '当前输入',
      body:
        uploads.source && uploads.target
          ? `${uploads.source.file.name} → ${uploads.target.file.name}`
          : isAppMode
            ? `等待${currentSlotCopy.source.fieldName}与${currentSlotCopy.target.fieldName}。`
            : '等待 source_image 与 target_image。',
    },
    {
      title: isAppMode ? '检测证据' : '实时证据',
      body:
        result?.status === 'ok'
          ? isAppMode
            ? `${appVerdict.label} · 匹配度 ${formatPercent(selectedScores.evidenceMatch, 2)} · 痕迹 ${formatPercent(
                selectedScores.traceActivation,
                2,
              )}`
            : `Defense ${formatPercent(selectedScores.defenseScore, 2)} · Match ${formatPercent(
                selectedScores.evidenceMatch,
                2,
              )} · Trace ${formatPercent(selectedScores.traceActivation, 2)} · ${backendLabel}`
          : isAppMode
            ? appVerdict.summary
            : METHOD_CARDS[2].body,
    },
  ]
  const activeOutputLabel =
    evidenceView === 'output'
      ? isAppMode ? '检测输出' : 'Backend Output'
      : evidenceView === 'watermark'
        ? isAppMode ? '恢复水印' : 'Watermark Recovery'
        : isAppMode ? '异常定位图' : 'Evidence Match Map'
  const isWatermarkView = evidenceView === 'watermark'
  const activeOutputImage =
    evidenceView === 'output' ? outputImage : evidenceView === 'watermark' ? watermarkImage : localizationImage
  const stageOutputImage = isWatermarkView ? outputImage || watermarkImage : activeOutputImage
  const stageOutputLabel =
    isWatermarkView
      ? outputImage
        ? isAppMode ? '检测输出' : 'Backend Output'
        : isAppMode ? '恢复水印' : 'Watermark Recovery'
      : activeOutputLabel
  const stageOutputIsWatermarkRecovery = isWatermarkView && !outputImage && Boolean(watermarkImage)
  const watermarkSourceLabel =
    result?.watermark_source === 'uploaded'
      ? 'Uploaded'
      : result?.watermark_source
        ? result.watermark_source
        : uploads.watermark
          ? 'Uploaded'
          : 'Generated'
  const displayWatermarkSourceLabel =
    isAppMode && watermarkSourceLabel === 'Uploaded'
      ? '用户上传'
      : isAppMode && watermarkSourceLabel === 'Generated'
        ? '系统生成'
        : watermarkSourceLabel
  const selectedHistory = history.find((item) => item.id === selectedHistoryId) ?? null
  const selectedExplanation = MODEL_EXPLANATIONS[selectedModel]
  const selectedWatermarkAnalysis = WATERMARK_MODEL_ANALYSIS[selectedModel]
  const watermarkVerdictCopy =
    typeof selectedScores.evidenceMatch === 'number'
      ? selectedWatermarkAnalysis.verdict(
          formatPercent(selectedScores.evidenceMatch, 1),
          formatPercent(selectedModelMetrics.accuracyPatch, 1),
        )
      : '完成一次推理后，这里会按当前模型解释水印恢复结果。'
  const watermarkSourceNote =
    watermarkSourceLabel === 'Uploaded'
      ? '使用上传水印，便于追踪自定义证据源。'
      : '后端生成分形码，便于统一比较七个模型。'
  const swapModelCount = models.filter((model) =>
    MODEL_EXPLANATIONS[model].category.includes('换脸') || MODEL_EXPLANATIONS[model].category.includes('替换'),
  ).length
  const reenactModelCount = models.length - swapModelCount

  const appendLog = useCallback((level: LogLevel, message: string) => {
    setLogs((current) => [createLog(level, message), ...current].slice(0, 80))
  }, [])

  const saveHistoryRecord = useCallback((record: HistoryRecord) => {
    setHistory((current) => {
      const next = [record, ...current.filter((item) => item.id !== record.id)].slice(0, MAX_HISTORY_ITEMS)
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next))
      return next
    })
    setSelectedHistoryId(record.id)
  }, [])

  const selectModel = (model: ModelName) => {
    setSelectedModel(model)
    setResult(null)
    setInferError('')
    setStatus('idle')
    appendLog('INFO', `已选择模型：${model}`)
  }

  const openWorkbenchForModel = (model: ModelName) => {
    selectModel(model)
    setPageMode('workbench')
  }

  useEffect(() => {
    window.localStorage.setItem(PRESENTATION_STORAGE_KEY, presentationMode)
  }, [presentationMode])

  useEffect(() => {
    let cancelled = false

    async function loadModels() {
      try {
        let payload: BenchmarkPayload
        let sourceLabel = '/api/results'

        try {
          const response = await fetch(`${API_BASE}/api/results`)
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`)
          }
          payload = await readJsonResponse<BenchmarkPayload>(response)
        } catch {
          const response = await fetch(`${API_BASE}/api/models`)
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`)
          }
          const modelsPayload = await readJsonResponse<BenchmarkPayload>(response)
          payload = {
            ...modelsPayload,
            deepfake:
              modelsPayload.deepfake ??
              Object.entries(modelsPayload.model_metrics ?? {}).map(([model, metrics]) => ({
                ...metrics,
                model,
              })),
          }
          sourceLabel = '/api/models'
        }

        const nextModels = [
          ...(payload.models ?? []),
          ...(payload.deepfake?.map((item) => item.model).filter((model): model is string => typeof model === 'string') ?? []),
        ].filter(isModelName)
        const uniqueModels = Array.from(new Set(nextModels))

        if (!cancelled && uniqueModels.length > 0) {
          setModels(uniqueModels)
          setSelectedModel((current) => (uniqueModels.includes(current) ? current : uniqueModels[0]))
          setBenchmarkData(payload)
          setModelsError('')
          appendLog('SUCCESS', `基准数据已从 ${sourceLabel} 加载，共 ${uniqueModels.length} 个模型。`)
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof Error
              ? `后端基准数据暂不可用，已启用内置七模型展示数据。${error.message}`
              : '后端基准数据暂不可用，已启用内置七模型展示数据。'
          setModelsError(message)
          appendLog('ERROR', message)
        }
      }
    }

    loadModels()

    return () => {
      cancelled = true
    }
  }, [appendLog])

  useEffect(() => {
    const trackedUrls = objectUrlsRef.current

    return () => {
      trackedUrls.forEach((url) => URL.revokeObjectURL(url))
      trackedUrls.clear()
    }
  }, [])

  useEffect(() => {
    if (!isWatermarkZoomOpen) {
      return
    }

    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setWatermarkZoomOpen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isWatermarkZoomOpen])

  const updateUpload = (slot: UploadSlot, file: File) => {
    const validationError = validateImageFile(file)
    if (validationError) {
      setInferError(validationError)
      appendLog('ERROR', `${currentSlotCopy[slot].fieldName} 上传失败：${validationError}`)
      return
    }

    const previewUrl = URL.createObjectURL(file)
    objectUrlsRef.current.add(previewUrl)

    setUploads((current) => {
      if (current[slot]) {
        URL.revokeObjectURL(current[slot].previewUrl)
        objectUrlsRef.current.delete(current[slot].previewUrl)
      }
      return {
        ...current,
        [slot]: {
          file,
          previewUrl,
        },
      }
    })
    setResult(null)
    setInferError('')
    setStatus('idle')
    appendLog('INFO', `${currentSlotCopy[slot].fieldName} 上传成功：${file.name}`)
    if (file.size > LARGE_IMAGE_BYTES) {
      appendLog('INFO', `${file.name} 图片较大，可能导致推理耗时增加。`)
    }
    if (slot !== 'watermark' && /watermark|wm|mark|水印/i.test(file.name)) {
      appendLog('INFO', `${file.name} 文件名像水印图，请确认是否上传到了正确位置。`)
    }
  }

  const clearUpload = (slot: UploadSlot) => {
    setUploads((current) => {
      if (current[slot]) {
        URL.revokeObjectURL(current[slot].previewUrl)
        objectUrlsRef.current.delete(current[slot].previewUrl)
      }
      return {
        ...current,
        [slot]: null,
      }
    })
    setResult(null)
    setInferError('')
    setStatus('idle')
    appendLog('INFO', `已清除 ${currentSlotCopy[slot].fieldName}。`)
  }

  const resetAll = () => {
    Object.values(uploads).forEach((asset) => {
      if (asset) {
        URL.revokeObjectURL(asset.previewUrl)
        objectUrlsRef.current.delete(asset.previewUrl)
      }
    })
    setUploads({ source: null, target: null, watermark: null })
    setResult(null)
    setInferError('')
    setStatus('idle')
    appendLog('INFO', '已重置当前任务输入。')
  }

  const runInference = async () => {
    if (!uploads.source || !uploads.target) {
      const message = missingInputs.length > 0 ? `请先上传：${missingInputs.join('、')}` : '请先上传完整输入。'
      setInferError(message)
      appendLog('ERROR', message)
      return
    }

    const payload = new FormData()
    payload.append('model_name', selectedModel)
    payload.append('source_image', uploads.source.file)
    payload.append('target_image', uploads.target.file)
    if (uploads.watermark) {
      payload.append('watermark', uploads.watermark.file)
    }

    setStatus('loading')
    setInferError('')
    setResult(null)
    appendLog(
      'RUNNING',
      isAppMode ? `正在检测图像，当前场景：${selectedModel}。` : `正在调用 /api/infer，模型：${selectedModel}。`,
    )

    try {
      const response = await fetch(`${API_BASE}/api/infer`, {
        method: 'POST',
        body: payload,
      })
      const data = await readJsonResponse<InferResponse>(response)

      if (!response.ok || data.status !== 'ok') {
        throw new Error(data.error || `模型返回失败状态：${data.status || response.status}`)
      }

      const resultSnapshot = {
        ...data,
        output_image_base64: undefined,
      }
      setResult(resultSnapshot)
      setStatus('success')
      const nextAccuracy = normalizeMetricValue(data.metrics?.accuracy)
      const nextAccuracyPatch = normalizeMetricValue(data.metrics?.accuracy_patch)
      const nextMetrics: PresentedModelMetrics = {
        ...getModelMetrics(selectedModel),
        accuracy: nextAccuracy,
        accuracyPatch: nextAccuracyPatch,
        auc: activeResultMetrics.auc ?? getModelMetrics(selectedModel).auc,
        source: 'Live',
      }
      const nextScores = calculateScoringBreakdown(nextMetrics, commonBenchmark)
      const nextVerdict = getAppVerdict('success', nextScores, nextMetrics)
      appendLog(
        'SUCCESS',
        isAppMode
          ? `检测完成：${nextVerdict.label}，匹配度 ${formatPercent(nextScores.evidenceMatch)}，篡改痕迹 ${formatPercent(nextScores.traceActivation)}。`
          : `推理完成：Defense ${formatPercent(nextScores.defenseScore)}，Evidence Match ${formatPercent(nextScores.evidenceMatch)}，Trace ${formatPercent(nextScores.traceActivation)}。`,
      )
      saveHistoryRecord({
        id: createTimestampedId(selectedModel),
        createdAt: nowDateTime(),
        modelName: selectedModel,
        sourceName: uploads.source.file.name,
        targetName: uploads.target.file.name,
        watermarkName: uploads.watermark?.file.name ?? '未上传',
        status: 'success',
        accuracy: nextAccuracy,
        accuracyPatch: nextAccuracyPatch,
        fakeScore: nextScores.traceActivation,
        defenseScore: nextScores.defenseScore,
        evidenceMatch: nextScores.evidenceMatch,
        traceActivation: nextScores.traceActivation,
        reportExported: false,
        responseSnapshot: resultSnapshot,
      })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '推理请求失败，请检查后端 /api/infer。'
      setInferError(message)
      setResult({
        model_name: selectedModel,
        status: 'failed',
        error: message,
      })
      setStatus('failed')
      appendLog('ERROR', message)
      saveHistoryRecord({
        id: createTimestampedId(selectedModel),
        createdAt: nowDateTime(),
        modelName: selectedModel,
        sourceName: uploads.source.file.name,
        targetName: uploads.target.file.name,
        watermarkName: uploads.watermark?.file.name ?? '未上传',
        status: 'failed',
        accuracy: undefined,
        accuracyPatch: undefined,
        fakeScore: undefined,
        reportExported: false,
        responseSnapshot: {
          model_name: selectedModel,
          status: 'failed',
          error: message,
        },
        error: message,
      })
    }
  }

  const exportReport = () => {
    const generatedAt = new Date().toLocaleString('zh-CN', {
      hour12: false,
    })
    const reportPayload =
      result ?? {
        model_name: selectedModel,
        status: 'pending',
        metrics: activeResultMetrics,
      }
    const benchmarkRows = sortedModels
      .map((model) => {
        const modelMetrics = getModelMetrics(model)
        const modelScores = calculateScoringBreakdown(modelMetrics, commonBenchmark)
        return `| ${model} | ${formatPercent(modelScores.defenseScore, 2)} | ${formatPercent(modelScores.detectionAuc, 2)} | ${formatPercent(modelScores.evidenceMatch, 2)} | ${formatPercent(modelScores.traceActivation, 2)} | ${formatPercent(modelMetrics.accuracyPatch, 2)} | ${modelMetrics.source} |`
      })
      .join('\n')
    const visualRowsMarkdown = visualRows
      .map((row) => {
        const digits = row.metric === 'LPIPS' ? 4 : 3
        return `| ${row.metric} | ${formatMetricNumber(row.current, digits)} | ${formatMetricNumber(row.reference, digits)} | ${formatSignedNumber(row.delta, digits)} |`
      })
      .join('\n')
    const uploadRows = (Object.keys(uploads) as UploadSlot[])
      .map((slot) => {
        const asset = uploads[slot]
        return `| ${currentSlotCopy[slot].fieldName} | ${asset ? asset.file.name : '未上传'} | ${asset ? formatBytes(asset.file.size) : '--'} |`
      })
      .join('\n')
    const reportTitle = isAppMode
      ? '# AI 图像取证工作台检测报告'
      : '# Deepfake Watermark Arena 深伪水印竞技场分析报告'
    const reportIdentityLines = isAppMode
      ? [
          `当前场景：${selectedModel}（${APP_MODEL_CAPABILITY[selectedModel]}）`,
          `检测结论：${appVerdict.label}`,
          `任务状态：${presentationStatusLabel}`,
        ]
      : [
          `当前模型：${selectedModel}`,
          `模型能力：${selectedMeta.capability}`,
          `接口类型：${selectedMeta.protocol}`,
          `任务状态：${presentationStatusLabel}`,
        ]
    const backendLines = isAppMode
      ? [
          '## 检测流程',
          '',
          `服务地址：${API_BASE || '同源服务'}`,
          '输入原始图和待检测图后，系统会调用检测服务恢复隐藏水印，并生成输出图、恢复水印和异常定位图。',
          uploads.watermark ? '水印来源：用户上传' : '水印来源：系统生成',
        ]
      : [
          '## 后端接口',
          '',
          `服务地址：${API_BASE || '同源服务'}`,
          '基准结果：GET /api/results',
          '论文指标：GET /api/paper-metrics',
          '模型列表：GET /api/models（fallback）',
          '推理任务：POST /api/infer',
          'FormData 字段：model_name、source_image、target_image、watermark（可选）',
        ]
    const metricLines = isAppMode
      ? [
          `综合可信度：${formatPercent(selectedScores.defenseScore, 2)}`,
          `证据匹配度：${formatPercent(selectedScores.evidenceMatch, 2)}`,
          `检测稳定性：${formatPercent(selectedScores.detectionAuc, 2)}`,
          `图像自然度：${formatPercent(selectedScores.visualIntegrity, 2)}`,
          `常规处理稳定性：${formatPercent(selectedScores.benignRobustness, 2)}`,
          `痕迹区分度：${formatPercent(selectedScores.traceSeparation, 2)}`,
          `篡改痕迹：${formatPercent(selectedScores.traceActivation, 2)}`,
          `局部恢复情况：${formatPercent(selectedModelMetrics.accuracyPatch, 2)}`,
          inferError ? `错误信息：${inferError}` : '错误信息：无',
        ]
      : [
          `Defense Score：${formatPercent(selectedScores.defenseScore, 2)}`,
          `Defense Formula：${DEFENSE_FORMULA}`,
          `Evidence Match Rate：${formatPercent(selectedScores.evidenceMatch, 2)}`,
          `Evidence Match Formula：${MATCH_FORMULA}`,
          `Detection AUC：${formatPercent(selectedScores.detectionAuc, 2)}`,
          `Visual Integrity：${formatPercent(selectedScores.visualIntegrity, 2)}`,
          `Benign Robustness：${formatPercent(selectedScores.benignRobustness, 2)}`,
          `Trace Separation：${formatPercent(selectedScores.traceSeparation, 2)}`,
          `Evidence Completeness：${formatPercent(selectedScores.evidenceCompleteness, 2)}`,
          `Trace Activation：${formatPercent(selectedScores.traceActivation, 2)}`,
          `Raw Bit Accuracy：${formatPercent(selectedModelMetrics.accuracy, 2)}`,
          `Raw Patch Recovery：${formatPercent(selectedModelMetrics.accuracyPatch, 2)}`,
          inferError ? `错误信息：${inferError}` : '错误信息：无',
        ]

    const report = [
      reportTitle,
      '',
      `生成时间：${generatedAt}`,
      ...reportIdentityLines,
      '',
      ...backendLines,
      '',
      '## 输入文件',
      '',
      '| 字段 | 文件 | 大小 |',
      '| --- | --- | --- |',
      uploadRows,
      '',
      '## 指标结果',
      '',
      ...metricLines,
      '',
      isAppMode ? '## 图像自然度（Visual Integrity）' : '## Visual Integrity（Table 1）',
      '',
      isAppMode ? '| 指标 | 当前值 | 论文基准 | 差异 |' : '| Metric | Current | Paper 512 | Delta |',
      '| --- | --- | --- | --- |',
      visualRowsMarkdown,
      '',
      isAppMode ? '## 七模型对比' : '## 七模型基准',
      '',
      isAppMode
        ? '| 模型 | 综合可信度 | 检测稳定性 | 证据匹配度 | 篡改痕迹 | 局部恢复 | 来源 |'
        : '| Model | Defense Score | Detection AUC | Evidence Match | Trace Activation | Raw Patch | Source |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      benchmarkRows,
      '',
      ...(isAppMode
        ? ['## 结果说明', '', appVerdict.summary, appVerdict.detail]
        : ['## 后端返回快照', '', '```json', JSON.stringify(reportPayload, null, 2), '```']),
      '',
    ]
      .join('\n')

    const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = createTimestampedFilename(`deepfake-watermark-report-${selectedModel}`, 'md')
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    appendLog('SUCCESS', '分析报告已导出。')
    if (selectedHistoryId) {
      setHistory((current) => {
        const next = current.map((item) =>
          item.id === selectedHistoryId ? { ...item, reportExported: true } : item,
        )
        window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next))
        return next
      })
    }
  }

  const clearLogs = () => {
    setLogs([createLog('INFO', '日志已清空，工作台继续监听任务事件。')])
  }

  const clearHistory = () => {
    setHistory([])
    setSelectedHistoryId('')
    window.localStorage.removeItem(HISTORY_STORAGE_KEY)
    appendLog('INFO', '最近实验记录已清空。')
  }

  const exportHistory = () => {
    const payload = JSON.stringify(history, null, 2)
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = createTimestampedFilename('deepfake-watermark-history', 'json')
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    appendLog('SUCCESS', '历史任务记录已导出。')
  }

  return (
    <main className={`app-shell mode-${viewMode} page-${pageMode} presentation-${presentationMode}`}>
      <div className="ambient-grid" aria-hidden="true">
        <span className="light-bar bar-a" />
        <span className="light-bar bar-b" />
        <span className="light-bar bar-c" />
      </div>

      <header className="nav-bar">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">
            <ShieldCheck />
          </span>
          <span>
            <strong>{presentationMeta.title}</strong>
            <em>{navSubtitle}</em>
          </span>
        </div>
        <div className="presentation-switch" role="tablist" aria-label="呈现模式">
          {(Object.keys(PRESENTATION_MODES) as PresentationMode[]).map((mode) => (
            <button
              type="button"
              key={mode}
              className={presentationMode === mode ? 'active' : ''}
              onClick={() => setPresentationMode(mode)}
              role="tab"
              aria-selected={presentationMode === mode}
            >
              {PRESENTATION_MODES[mode].label}
            </button>
          ))}
        </div>
        <div className="mode-switch" role="tablist" aria-label="视图模式">
          {(Object.keys(VIEW_MODES) as ViewMode[]).map((mode) => (
            <button
              type="button"
              key={mode}
              className={viewMode === mode ? 'active' : ''}
              onClick={() => {
                setViewMode(mode)
                setPageMode('workbench')
              }}
              role="tab"
              aria-selected={viewMode === mode}
            >
              {VIEW_MODES[mode].label}
            </button>
          ))}
        </div>
        <div className="page-switch" aria-label="页面入口">
          <button
            type="button"
            className={pageMode === 'workbench' ? 'active' : ''}
            onClick={() => setPageMode('workbench')}
            title="返回推理工作台"
          >
            <Cpu aria-hidden="true" />
            工作台
          </button>
          <button
            type="button"
            className={pageMode === 'models' ? 'active' : ''}
            onClick={() => setPageMode('models')}
            title="查看使用说明"
          >
            <Layers3 aria-hidden="true" />
            使用说明
          </button>
        </div>
        <div className="nav-metrics" aria-label="system status">
          <span>
            <Cpu aria-hidden="true" />
            {models.length} 个模型
          </span>
          <span>
            <Network aria-hidden="true" />
            {tensorCount} Tensor
          </span>
          <span>
            <Database aria-hidden="true" />
            {benchmarkSource} 基准
          </span>
          <button
            type="button"
            className="nav-report-button"
            onClick={exportReport}
            disabled={status === 'loading'}
            title="导出当前分析报告"
          >
            <Download aria-hidden="true" />
            导出报告
          </button>
        </div>
      </header>

      {pageMode === 'models' ? (
        <section className="model-guide-page">
          <div className="model-guide-hero">
            <div>
              <span className="eyebrow">{isAppMode ? '应用版使用说明' : '专业版使用说明'}</span>
              <h1>{isAppMode ? '按步骤完成检测，并看懂结果' : '模型选择参考与能力依据'}</h1>
            </div>
            <div className="guide-stat-stack">
              <div>
                <span>{isAppMode ? '可选模型' : 'Models'}</span>
                <strong>{models.length}</strong>
              </div>
              <div>
                <span>{isAppMode ? '换脸类' : 'Swap-Oriented'}</span>
                <strong>{swapModelCount}</strong>
              </div>
              <div>
                <span>{isAppMode ? '复演 / 编辑' : 'Reenact / Edit'}</span>
                <strong>{reenactModelCount}</strong>
              </div>
            </div>
          </div>

          {isAppMode ? (
            <AppGuideSection
              models={models}
              selectedModel={selectedModel}
              onOpenWorkbench={openWorkbenchForModel}
              onSelect={selectModel}
            />
          ) : (
            <>
              <div className="guide-section-heading">
                <span>模型选择参考</span>
                <p>保留论文来源、接口差异和取证观察点，便于专业展示、答辩说明和复现实验。</p>
              </div>
              <div className="model-guide-layout">
                <div className="model-explain-grid" aria-label="七模型使用说明入口">
                  {models.map((model) => (
                    <ModelExplainCard
                      key={model}
                      active={selectedModel === model}
                      model={model}
                      onOpenWorkbench={openWorkbenchForModel}
                      onSelect={selectModel}
                    />
                  ))}
                  <EvidenceFiller className="model-explain-filler" />
                </div>

                <aside
                  className="model-detail-panel"
                  style={{ '--model-accent': selectedMeta.accent } as CSSProperties}
                >
                  <div className="detail-kicker">
                    <span>{selectedMeta.family}</span>
                    <strong>{selectedModel}</strong>
                  </div>
                  <h2>{selectedExplanation.paper}</h2>
                  <div className="detail-pills">
                    <span>{selectedExplanation.venue}</span>
                    <span>{selectedExplanation.category}</span>
                    <span>{selectedMeta.protocol} 接口</span>
                  </div>

                  <div className="detail-section">
                    <span>模型核心功能</span>
                    <p>{selectedExplanation.readmeFocus}</p>
                  </div>
                  <div className="detail-section">
                    <span>输入与输出</span>
                    <p>{selectedExplanation.inputOutput}</p>
                  </div>
                  <div className="detail-section">
                    <span>权重与依赖</span>
                    <p>{selectedExplanation.checkpoints}</p>
                  </div>
                  <div className="detail-section">
                    <span>推理方式</span>
                    <p>{selectedExplanation.inference}</p>
                  </div>

                  <div className="detail-list">
                    <span>核心理解</span>
                    {selectedExplanation.core.map((item) => (
                      <p key={item}>{item}</p>
                    ))}
                  </div>

                  <div className="best-for-panel">
                    <span>适合观察</span>
                    <div>
                      {selectedExplanation.bestFor.map((item) => (
                        <strong key={item}>{item}</strong>
                      ))}
                    </div>
                  </div>

                  <button type="button" className="primary-action guide-primary-action" onClick={() => openWorkbenchForModel(selectedModel)}>
                    <Zap aria-hidden="true" />
                    <span>进入 {selectedModel} 推理</span>
                  </button>
                </aside>
              </div>
              <CompetitionGuideSection
                activeTab={competitionTab}
                benchmarkSource={benchmarkSource}
                modelCount={models.length}
                onTabChange={setCompetitionTab}
                tensorCount={tensorCount}
              />
            </>
          )}
        </section>
      ) : (
        <>
      <section className="overview-panel">
        <div className="briefing-card">
          <span className="eyebrow">{isAppMode ? '图像取证 · 隐藏水印检测' : '深伪取证 · 水印鲁棒性验证'}</span>
          <h1>{isAppMode ? 'AI 图像取证工作台' : '深伪水印验证工作台'}</h1>
          <p>{overviewCopy}</p>
          <div className="briefing-actions">
            {sortedModels.slice(0, 3).map((model) => {
              const modelScores = calculateScoringBreakdown(getModelMetrics(model), commonBenchmark)
              return (
                <button
                  type="button"
                  key={model}
                  className={selectedModel === model ? 'active' : ''}
                  onClick={() => selectModel(model)}
                  style={{ '--model-accent': MODEL_COPY[model].accent } as CSSProperties}
                >
                  <span>{isAppMode ? `${model} · ${APP_MODEL_CAPABILITY[model]}` : model}</span>
                  <strong>{formatPercent(modelScores.defenseScore, 1)}</strong>
                </button>
              )
            })}
          </div>
        </div>

        <div className="focus-card">
          <div className="focus-copy">
            <span>{isAppMode ? '当前检测' : 'Current Focus'}</span>
            <strong>{isAppMode ? activeModelDescription : viewMeta.title}</strong>
          </div>
          <div className="focus-metrics">
            <div>
              <span>{isAppMode ? '检测方式' : 'Active Model'}</span>
              <strong>{selectedModel}</strong>
            </div>
            <div>
              <span>{isAppMode ? '综合可信度' : 'Best Defense'}</span>
              <strong>{formatPercent(bestDefenseScore, 1)}</strong>
            </div>
            <div>
              <span>{isAppMode ? '接口状态' : 'API Endpoints'}</span>
              <strong>05</strong>
            </div>
          </div>
        </div>

        <div className="mini-scanner" aria-hidden="true">
          <div className="scanner-card">
            <span className="scanner-ring ring-one" />
            <span className="scanner-ring ring-two" />
            <span className="scanner-plate" />
            <ScanFace />
          </div>
          <div className="signal-column">
            {models.slice(0, 4).map((model, index) => (
              <span key={model} style={{ '--delay': `${index * 110}ms` } as CSSProperties}>
                {model}
              </span>
            ))}
          </div>
        </div>
      </section>

      {modelsError ? (
        <div className="notice">
          <AlertTriangle aria-hidden="true" />
          <span>{modelsError}</span>
        </div>
      ) : null}

      <section className="model-runway" aria-label="model selector">
        <div className="section-title">
          <span>01</span>
          <div>
            <h2>{isAppMode ? '深伪攻击场景' : '七模型防护评分矩阵'}</h2>
            <p>{isAppMode ? '选择一种常见深伪处理方式，查看隐藏证据是否还能恢复。' : DEFENSE_FORMULA}</p>
          </div>
        </div>

        <div className="model-rail">
          {models.map((model) => {
            const meta = MODEL_COPY[model]
            const modelMetrics = getModelMetrics(model)
            const modelScores = calculateScoringBreakdown(modelMetrics, commonBenchmark)
            const active = selectedModel === model

            return (
              <button
                type="button"
                key={model}
                className={`model-tile ${active ? 'active' : ''}`}
                onClick={() => selectModel(model)}
                style={{ '--model-accent': meta.accent } as CSSProperties}
                title={`选择 ${model}`}
              >
                <span className="tile-index">{String(models.indexOf(model) + 1).padStart(2, '0')}</span>
                <span className="tile-name">
                  <strong>{model}</strong>
                  <em>{isAppMode ? APP_MODEL_CAPABILITY[model] : meta.family}</em>
                </span>
                <span className="tile-route">{meta.protocol}</span>
                <span className="tile-bars" aria-hidden="true">
                  <i style={{ width: `${(modelScores.defenseScore ?? 0) * 100}%` }} />
                  <b style={{ width: `${(modelScores.evidenceMatch ?? 0) * 100}%` }} />
                </span>
                <span className="tile-score">
                  {formatPercent(modelScores.defenseScore)}
                  <small>{modelMetrics.source}</small>
                </span>
              </button>
            )
          })}
          <EvidenceFiller className="model-rail-filler" />
        </div>
      </section>

      <section className="workbench">
        <section className="task-console">
          <div className="section-title">
            <span>02</span>
            <div>
              <h2>{isAppMode ? '检测任务' : '任务控制台'}</h2>
              <p>{activeModelDescription}</p>
            </div>
          </div>

          <div className="active-model">
            <span className="active-accent" style={{ background: selectedMeta.accent }} />
            <div>
              <em>{isAppMode ? '当前检测方式' : 'Active Model'}</em>
              <strong>{selectedModel}</strong>
            </div>
            <span className="protocol-pill">{selectedMeta.protocol}</span>
          </div>

          <div className="upload-grid">
            <UploadDropzone
              asset={uploads.source}
              hint={getUploadHint('source', uploads.source)}
              slot="source"
              onSelect={updateUpload}
              onClear={clearUpload}
              disabled={status === 'loading'}
              presentationMode={presentationMode}
            />
            <UploadDropzone
              asset={uploads.target}
              hint={getUploadHint('target', uploads.target)}
              slot="target"
              onSelect={updateUpload}
              onClear={clearUpload}
              disabled={status === 'loading'}
              presentationMode={presentationMode}
            />
            <UploadDropzone
              asset={uploads.watermark}
              hint={getUploadHint('watermark', uploads.watermark)}
              slot="watermark"
              onSelect={updateUpload}
              onClear={clearUpload}
              disabled={status === 'loading'}
              presentationMode={presentationMode}
            />
          </div>

          <div className={`input-guide ${canInfer ? 'ready' : ''}`}>
            <span>{inputGuide}</span>
          </div>

          <div className="action-row">
            <button
              type="button"
              className="primary-action"
              disabled={!canInfer}
              onClick={runInference}
            >
              {status === 'loading' ? <Loader2 className="spin" aria-hidden="true" /> : <Zap aria-hidden="true" />}
              <span>
                {status === 'loading'
                  ? isAppMode ? '正在检测' : 'Inferencing'
                  : isAppMode ? '开始检测' : 'Run Inference'}
              </span>
            </button>
            <button type="button" className="secondary-action" onClick={resetAll} disabled={status === 'loading'}>
              <RefreshCcw aria-hidden="true" />
              <span>{isAppMode ? '重置' : 'Reset'}</span>
            </button>
            <button
              type="button"
              className="secondary-action report-action"
              onClick={exportReport}
              disabled={status === 'loading'}
            >
              <Download aria-hidden="true" />
              <span>导出分析报告</span>
            </button>
          </div>

          {inferError ? (
            <div className="error-panel">
              <AlertTriangle aria-hidden="true" />
              <span>{inferError}</span>
            </div>
          ) : null}

          <div className="pipeline-monitor">
            <div className="mini-panel-head">
              <Radio aria-hidden="true" />
              <span>{isAppMode ? '检测流程' : 'Pipeline Monitor'}</span>
            </div>
            <div className="pipeline-steps">
              {PIPELINE_STEPS.map((step, index) => {
                const state = getPipelineState(index, status, uploads)
                const StepIcon = step.icon
                return (
                  <div className={`pipeline-step ${state}`} key={step.label}>
                    <span className="step-icon">
                      <StepIcon aria-hidden="true" />
                    </span>
                    <div>
                      <strong>{step.label}</strong>
                      <em>{step.detail}</em>
                    </div>
                    <i aria-hidden="true" />
                  </div>
                )
              })}
            </div>
          </div>

          <div className="task-log-panel">
            <div className="mini-panel-head split">
              <span>任务日志</span>
              <button type="button" onClick={clearLogs}>清空</button>
            </div>
            <div className="log-stream" aria-live="polite">
              {logs.map((log) => (
                <div className={`log-line ${log.level.toLowerCase()}`} key={log.id}>
                  <span>{log.time}</span>
                  <strong>{log.level}</strong>
                  <em>{log.message}</em>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="result-theater">
          <div className="theater-head">
            <div>
              <span>03</span>
              <h2>{isAppMode ? '检测结果' : '推理结果舞台'}</h2>
            </div>
            <div className="evidence-tabs" role="tablist" aria-label="证据视图">
              {[
                ['output', '输出'],
                ['watermark', '水印'],
                ['localization', '定位'],
              ].map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  className={evidenceView === key ? 'active' : ''}
                  onClick={() => {
                    const nextView = key as EvidenceView
                    setEvidenceView(nextView)
                    if (nextView !== 'watermark') {
                      setWatermarkZoomOpen(false)
                    }
                  }}
                  role="tab"
                  aria-selected={evidenceView === key}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={`status-chip ${status}`}>
              <StatusIcon status={status} />
              <strong>{presentationStatusLabel}</strong>
            </div>
          </div>

          <div className={`app-verdict-card ${isAppMode ? 'app-mode' : 'pro-mode'} ${resultVerdict.tone}`}>
            <div className="app-verdict-main">
              <span>{resultVerdict.label}</span>
              <strong>{resultVerdict.summary}</strong>
              <p>{resultVerdict.detail}</p>
            </div>
            <div className="app-verdict-metrics">
              {resultVerdictMetrics.map((metric) => (
                <div key={metric.label}>
                  <span>{metric.label}</span>
                  <strong>{formatPercent(metric.value, 1)}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className={`image-stage ${isWatermarkView ? 'watermark-stage' : ''}`}>
            <div className="image-pane">
              {uploads.target ? (
                <img src={uploads.target.previewUrl} alt="Target preview" />
              ) : (
                <span className="placeholder">
                  <ImagePlus aria-hidden="true" />
                  {isAppMode ? '待检测图' : 'Target'}
                </span>
              )}
              <strong>{isAppMode ? '待检测图像' : 'Input Target'}</strong>
            </div>

            <div className="stage-bridge">
              <ArrowRight aria-hidden="true" />
              <span>{selectedModel}</span>
            </div>

            <div className={`image-pane output-pane evidence-${evidenceView} ${stageOutputIsWatermarkRecovery ? 'watermark-mode' : ''}`}>
              {evidenceView === 'localization' ? (
                <div className={`localization-view ${evidenceBaseImage ? 'has-image' : 'is-empty'}`}>
                  {status === 'loading' ? (
                    <span className="placeholder">
                      <Loader2 className="spin" aria-hidden="true" />
                      {isAppMode ? '处理中' : 'Processing'}
                    </span>
                  ) : (
                    <EvidenceMatchOverlay
                      accent={selectedMeta.accent}
                      baseImage={evidenceBaseImage}
                      mismatchRate={patchMismatchRate}
                      score={selectedScores.evidenceMatch}
                      seed={evidenceSeed}
                    />
                  )}
                </div>
              ) : stageOutputIsWatermarkRecovery && status !== 'loading' && stageOutputImage ? (
                <button
                  type="button"
                  className="watermark-viewer"
                  onClick={() => setWatermarkZoomOpen(true)}
                  aria-label="放大查看水印结果"
                  title="放大查看水印结果"
                >
                  <span className="watermark-canvas">
                    <img src={stageOutputImage} alt={stageOutputLabel} />
                  </span>
                  <span className="watermark-zoom-badge" aria-hidden="true">
                    <Maximize2 />
                  </span>
                </button>
              ) : status === 'loading' ? (
                <span className="placeholder">
                  <Loader2 className="spin" aria-hidden="true" />
                  {isAppMode ? '处理中' : 'Processing'}
                </span>
              ) : stageOutputImage ? (
                <img src={stageOutputImage} alt={stageOutputLabel} />
              ) : (
                <span className="placeholder">
                  {evidenceView === 'watermark' ? <Binary aria-hidden="true" /> : <ScanFace aria-hidden="true" />}
                  {stageOutputLabel}
                </span>
              )}
              <strong>{stageOutputLabel}</strong>
            </div>
          </div>

          {isWatermarkView ? (
            <div className="watermark-evidence-panel" style={{ '--watermark-accent': selectedMeta.accent } as CSSProperties}>
              <div className="watermark-proof">
                <div className="mini-panel-head split">
                  <span className="panel-title">
                    <Binary aria-hidden="true" />
                    {isAppMode ? '恢复水印' : 'Recovered watermark'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWatermarkZoomOpen(true)}
                    disabled={!watermarkImage || status === 'loading'}
                    title="放大查看恢复水印"
                  >
                    <Maximize2 aria-hidden="true" />
                    {isAppMode ? '放大' : 'Expand'}
                  </button>
                </div>
                {status === 'loading' ? (
                  <span className="watermark-proof-empty">
                    <Loader2 className="spin" aria-hidden="true" />
                    {isAppMode ? '正在恢复水印' : 'Decoder running'}
                  </span>
                ) : watermarkImage ? (
                  <button
                    type="button"
                    className="watermark-proof-image"
                    onClick={() => setWatermarkZoomOpen(true)}
                    aria-label="放大查看恢复水印"
                  >
                    <img src={watermarkImage} alt="Recovered watermark" />
                    <span>{isAppMode ? '恢复结果' : 'Decoder output'}</span>
                  </button>
                ) : (
                  <span className="watermark-proof-empty">
                    <Database aria-hidden="true" />
                    {isAppMode ? '等待恢复结果' : 'Waiting for recovery'}
                  </span>
                )}
              </div>

              <div className="watermark-analysis">
                <div className="watermark-analysis-head">
                  <span>
                    <ShieldCheck aria-hidden="true" />
                    {isAppMode ? '水印证据' : 'Watermark Evidence'}
                  </span>
                  <strong>{selectedModel}</strong>
                </div>
                <p>
                  {selectedWatermarkAnalysis.lead}
                </p>
                <div className="watermark-stat-grid">
                  <div>
                    <span>{isAppMode ? '来源' : 'Source'}</span>
                    <strong>{displayWatermarkSourceLabel}</strong>
                    <small>{watermarkSourceNote}</small>
                  </div>
                  <div>
                    <span>{isAppMode ? '局部恢复情况' : 'Patch Audit'}</span>
                    <strong>{formatPercent(selectedModelMetrics.accuracyPatch, 1)}</strong>
                    <small>{selectedWatermarkAnalysis.patchNote}</small>
                  </div>
                  <div>
                    <span>{isAppMode ? '图像自然度' : 'Visual Integrity'}</span>
                    <strong>{formatPercent(selectedScores.visualIntegrity, 1)}</strong>
                    <small>{selectedWatermarkAnalysis.visualNote}</small>
                  </div>
                </div>
                <div className="watermark-readout">
                  <span>
                    <Layers3 aria-hidden="true" />
                    <i>
                      <b>{selectedExplanation.category}</b>
                      <em>{selectedWatermarkAnalysis.focus}</em>
                    </i>
                  </span>
                  <span>
                    <Network aria-hidden="true" />
                    <i>
                      <b>{isAppMode ? '证据说明' : '当前证据判读'}</b>
                      <em>{watermarkVerdictCopy}</em>
                    </i>
                  </span>
                </div>
              </div>
            </div>
          ) : null}

          <div className="evidence-summary">
            <div>
              <span>{metricLabels.evidenceMatch}</span>
              <strong>{formatPercent(selectedScores.evidenceMatch)}</strong>
            </div>
            <div>
              <span>{isAppMode ? '检测结论' : 'Verdict'}</span>
              <strong>
                {isAppMode
                  ? appVerdict.label
                  : typeof selectedScores.evidenceMatch === 'number'
                    ? (selectedScores.evidenceMatch > 0.92 ? 'Match' : 'Review')
                    : 'Awaiting Result'}
              </strong>
            </div>
            <div>
              <span>{metricLabels.traceSignal}</span>
              <strong>{formatPercent(fakeScore)}</strong>
            </div>
          </div>
        </section>

        <aside className="analytics-console">
          <div className="section-title compact">
            <span>04</span>
            <div>
              <h2>{analyticsCopy.title}</h2>
              <p>{analyticsCopy.subtitle}</p>
            </div>
          </div>

          <div className="score-hero-card" style={{ '--score-accent': selectedMeta.accent } as CSSProperties}>
            <span>{analyticsCopy.scoreLead}</span>
            <strong>{formatPercent(selectedScores.defenseScore, 1)}</strong>
            <p>{analyticsCopy.scoreDetail}</p>
          </div>

          <div className="meter-pair dense">
            <MetricGauge label={metricLabels.evidenceMatch} value={selectedScores.evidenceMatch} accent="#7befb2" />
            <MetricGauge label={metricLabels.detectionAuc} value={selectedScores.detectionAuc} accent="#4cc9f0" />
            <MetricGauge label={metricLabels.visualIntegrity} value={selectedScores.visualIntegrity} accent="#f6c177" />
            <MetricGauge label={metricLabels.benignRobustness} value={selectedScores.benignRobustness} accent="#85dcb8" />
            <MetricGauge label={metricLabels.traceSeparation} value={selectedScores.traceSeparation} accent="#ffc2d1" />
            <MetricGauge label={metricLabels.rawBitAccuracy} value={selectedModelMetrics.accuracy} accent="#a1eafb" />
            <MetricGauge label={metricLabels.rawPatchRecovery} value={selectedModelMetrics.accuracyPatch} accent="#b9fbc0" />
          </div>

          <div className="visual-integrity-card">
            <div className="mini-panel-head">
              <Eye aria-hidden="true" />
              <span>{analyticsCopy.visualTitle}</span>
            </div>
            <div className="visual-metric-grid">
              {visualRows.map((row) => (
                <div key={row.metric}>
                  <span>{row.metric}</span>
                  <strong>{formatMetricNumber(row.current, row.metric === 'LPIPS' ? 4 : 3)}</strong>
                  <em>paper {formatMetricNumber(row.reference, row.metric === 'LPIPS' ? 4 : 3)}</em>
                  <small>{formatSignedNumber(row.delta, row.metric === 'LPIPS' ? 4 : 3)}</small>
                </div>
              ))}
            </div>
          </div>

          <div className="leaderboard">
            <div className="leader-head">
              <BarChart3 aria-hidden="true" />
              <span>{analyticsCopy.rankTitle}</span>
            </div>
            {sortedModels.map((model, index) => {
              const meta = MODEL_COPY[model]
              const modelMetrics = getModelMetrics(model)
              const modelScores = calculateScoringBreakdown(modelMetrics, commonBenchmark)
              return (
                <button
                  type="button"
                  className={`rank-row ${selectedModel === model ? 'active' : ''}`}
                  key={model}
                  onClick={() => selectModel(model)}
                  style={{ '--rank-accent': meta.accent } as CSSProperties}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <strong>{model}</strong>
                  <em>
                    {formatPercent(modelScores.defenseScore, 1)}
                    <small>
                      {isAppMode
                        ? `稳定性 ${formatPercent(modelScores.detectionAuc, 0)} · ${APP_MODEL_CAPABILITY[model]}`
                        : `AUC ${formatPercent(modelScores.detectionAuc, 0)} · ${modelMetrics.source}`}
                    </small>
                  </em>
                </button>
              )
            })}
          </div>

          {!isAppMode ? (
            <div className="response-panel">
              <div className="response-head">
                <Braces aria-hidden="true" />
                <span>{result?.status ?? 'pending'}</span>
              </div>
              <pre>
                {JSON.stringify(
                  result ?? {
                    model_name: selectedModel,
                    status: 'pending',
                    backend_mode: 'waiting_for_run',
                    output_image_url: null,
                    metrics: null,
                  },
                  null,
                  2,
                )}
              </pre>
            </div>
          ) : null}

          <div className="history-panel">
            <div className="history-head">
              <span>{analyticsCopy.historyTitle}</span>
              <div>
                <button type="button" onClick={exportHistory} disabled={history.length === 0}>
                  导出
                </button>
                <button type="button" onClick={clearHistory} disabled={history.length === 0}>
                  清空
                </button>
              </div>
            </div>
            <div className="history-list">
              {history.length === 0 ? (
                <p className="history-empty">{analyticsCopy.historyEmpty}</p>
              ) : (
                history.map((item) => (
                  <button
                    type="button"
                    className={`history-item ${selectedHistoryId === item.id ? 'active' : ''}`}
                    key={item.id}
                    onClick={() => setSelectedHistoryId(item.id)}
                  >
                    <span>
                      <strong>{item.modelName}</strong>
                      <em>{item.createdAt}</em>
                    </span>
                    <span>
                      <b>{formatPercent(item.defenseScore ?? item.accuracy, 1)}</b>
                      <i className={item.status}>{item.status}</i>
                    </span>
                  </button>
                ))
              )}
            </div>
            {selectedHistory ? (
              <div className="history-detail">
                <div>
                  <span>{isAppMode ? currentSlotCopy.source.fieldName : 'Source'}</span>
                  <strong>{selectedHistory.sourceName}</strong>
                </div>
                <div>
                  <span>{isAppMode ? currentSlotCopy.target.fieldName : 'Target'}</span>
                  <strong>{selectedHistory.targetName}</strong>
                </div>
                <div>
                  <span>{isAppMode ? '篡改痕迹' : 'Trace'}</span>
                  <strong>{formatPercent(selectedHistory.traceActivation ?? selectedHistory.fakeScore, 1)}</strong>
                </div>
                <div>
                  <span>{isAppMode ? '报告' : 'Report'}</span>
                  <strong>{selectedHistory.reportExported ? '已导出' : '未导出'}</strong>
                </div>
                {!isAppMode ? <pre>{JSON.stringify(selectedHistory.responseSnapshot, null, 2)}</pre> : null}
              </div>
            ) : null}
          </div>
        </aside>
      </section>

      <section className="evidence-lab">
        <div className="section-title">
          <span>05</span>
          <div>
            <h2>{evidenceCopy.title}</h2>
            <p>{evidenceCopy.subtitle}</p>
          </div>
        </div>

        <div className="evidence-rule-strip" aria-label={evidenceCopy.aria}>
          <div className="evidence-rule" style={{ '--rule-accent': '#7befb2' } as CSSProperties}>
            <div className="evidence-rule-head">
              <span>
                <ShieldCheck aria-hidden="true" />
                {evidenceCopy.matchRuleTitle}
              </span>
              <strong>{formatPercent(selectedScores.evidenceMatch, 1)}</strong>
            </div>
            <p>{evidenceCopy.matchRuleBody}</p>
          </div>
          <div className="evidence-rule" style={{ '--rule-accent': selectedMeta.accent } as CSSProperties}>
            <div className="evidence-rule-head">
              <span>
                <ScanFace aria-hidden="true" />
                {evidenceCopy.rawRuleTitle}
              </span>
              <strong>{formatPercent(selectedModelMetrics.accuracyPatch, 1)}</strong>
            </div>
            <p>{evidenceCopy.rawRuleBody}</p>
          </div>
          <div className="evidence-rule" style={{ '--rule-accent': '#f6c177' } as CSSProperties}>
            <div className="evidence-rule-head">
              <span>
                <BarChart3 aria-hidden="true" />
                {evidenceCopy.visualRuleTitle}
              </span>
              <strong>{formatPercent(selectedScores.visualIntegrity, 1)}</strong>
            </div>
            <p>{evidenceCopy.visualRuleBody}</p>
          </div>
        </div>

        <div className="lab-grid">
          <div className="patch-card">
            <div className="mini-panel-head evidence-panel-head">
              <span className="panel-title">
                <Eye aria-hidden="true" />
                <span>{evidenceCopy.mapTitle}</span>
              </span>
              <div className="map-mode-toggle" role="tablist" aria-label="Evidence map mode">
                {[
                  ['match', isAppMode ? '匹配图' : 'Match'],
                  ['raw', isAppMode ? '局部恢复' : 'Raw Patch'],
                ].map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    className={labEvidenceMode === key ? 'active' : ''}
                    onClick={() => setLabEvidenceMode(key as LabEvidenceMode)}
                    role="tab"
                    aria-selected={labEvidenceMode === key}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="evidence-frame">
              {status === 'loading' ? (
                <span className="lab-placeholder">
                  <Loader2 className="spin" aria-hidden="true" />
                  {isAppMode ? '处理中' : 'Processing'}
                </span>
              ) : labEvidenceMode === 'raw' && localizationImage ? (
                <img className="raw-localization-image" src={localizationImage} alt="Raw patch recovery overlay" />
              ) : labEvidenceMode === 'raw' ? (
                <PatchMap
                  accent={selectedMeta.accent}
                  className="raw-recovery-map"
                  mismatchRate={rawPatchMismatchRate}
                  seed={`${evidenceSeed}|raw`}
                />
              ) : (
                <EvidenceMatchOverlay
                  accent={selectedMeta.accent}
                  baseImage={evidenceBaseImage}
                  mismatchRate={patchMismatchRate}
                  score={selectedScores.evidenceMatch}
                  seed={evidenceSeed}
                />
              )}
            </div>
            <div className="legend-row">
              <span><i />{labEvidenceMode === 'raw' ? (isAppMode ? '已恢复' : 'Recovered') : (isAppMode ? '匹配' : 'Matched')}</span>
              <span><i className="bad" />{labEvidenceMode === 'raw' ? (isAppMode ? '受扰动' : 'Distorted') : (isAppMode ? '需复核' : 'Review')}</span>
            </div>
            <div className="lab-stat-row">
              <div>
                <span>{isAppMode ? '模型' : 'Model'}</span>
                <strong>{selectedModel}</strong>
              </div>
              <div>
                <span>{labEvidenceMode === 'raw' ? (isAppMode ? '局部恢复' : 'Raw Patch') : (isAppMode ? '匹配度' : 'Match')}</span>
                <strong>
                  {formatPercent(
                    labEvidenceMode === 'raw' ? selectedModelMetrics.accuracyPatch : selectedScores.evidenceMatch,
                    1,
                  )}
                </strong>
              </div>
              <div>
                <span>{isAppMode ? '篡改痕迹' : 'Trace'}</span>
                <strong>{formatPercent(selectedScores.traceActivation, 1)}</strong>
              </div>
            </div>
          </div>

          <div className="method-card-list">
            {liveMethodCards.map((card, index) => (
              <div className="method-card" key={card.title}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <strong>{card.title}</strong>
                <p>{card.body}</p>
              </div>
            ))}
          </div>

          <div className="benchmark-card">
            <div className="mini-panel-head">
              <Table2 aria-hidden="true" />
              <span>{evidenceCopy.benchmarkTitle}</span>
            </div>
            <div className="benchmark-table">
              <table>
                <thead>
                  <tr>
                    <th>{isAppMode ? '模型' : 'Model'}</th>
                    <th>{isAppMode ? '可信度' : 'Score'}</th>
                    <th>{isAppMode ? '稳定性' : 'AUC'}</th>
                    <th>{isAppMode ? '匹配' : 'Match'}</th>
                    <th>{isAppMode ? '痕迹' : 'Trace'}</th>
                    <th>{isAppMode ? '局部恢复' : 'Raw Patch'}</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedModels.map((model) => {
                    const modelMetrics = getModelMetrics(model)
                    const modelScores = calculateScoringBreakdown(modelMetrics, commonBenchmark)
                    return (
                      <tr key={model} className={selectedModel === model ? 'active' : ''}>
                        <td>
                          {model}
                          <small>{modelMetrics.source}</small>
                        </td>
                        <td>{formatPercent(modelScores.defenseScore, 1)}</td>
                        <td>{formatPercent(modelScores.detectionAuc, 1)}</td>
                        <td>{formatPercent(modelScores.evidenceMatch, 1)}</td>
                        <td>{formatPercent(modelScores.traceActivation, 1)}</td>
                        <td>{formatPercent(modelMetrics.accuracyPatch, 1)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="protocol-band">
        <div className="protocol-item">
          <Layers3 aria-hidden="true" />
          <span>GET</span>
          <strong>/api/results</strong>
        </div>
        <div className="protocol-item primary">
          <UploadCloud aria-hidden="true" />
          <span>POST</span>
          <strong>/api/infer</strong>
        </div>
        <div className="field-chain">
          <span>paper_metrics</span>
          <span>common</span>
          <span>deepfake</span>
          <span>visual_quality</span>
        </div>
        <div className="protocol-item">
          <Binary aria-hidden="true" />
          <span>Return</span>
          <strong>scores + evidence</strong>
        </div>
      </section>
      {isWatermarkZoomOpen && isWatermarkView && activeOutputImage ? (
        <div
          className="watermark-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Watermark Recovery"
          onClick={() => setWatermarkZoomOpen(false)}
        >
          <div className="watermark-lightbox-panel" onClick={(event) => event.stopPropagation()}>
            <div className="watermark-lightbox-head">
              <strong>{activeOutputLabel}</strong>
              <button
                type="button"
                className="watermark-lightbox-close"
                onClick={() => setWatermarkZoomOpen(false)}
                aria-label="关闭放大水印"
                title="关闭放大水印"
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="watermark-lightbox-frame">
              <img src={activeOutputImage} alt={activeOutputLabel} />
            </div>
          </div>
        </div>
      ) : null}
        </>
      )}
    </main>
  )
}

export default App
