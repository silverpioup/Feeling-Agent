# Windows 本机模式

这套配置面向一台 16 GB 显存的 RTX 5070 Ti，默认一次处理一个会话。三个角色共用同一份模型，切换伙伴时更换说话人、对话要求、表情与动作习惯。模型常驻期间，开多个服务或运行其他占显存很多的程序可能导致载入失败。

## 已部署的电脑

双击 [Feeling-Local.cmd](Feeling-Local.cmd)，或在项目目录运行以下命令。

```powershell
.\scripts\start_all.ps1 -Mode local -Open
```

打开设置看「本机」状态。待命表示权重装好了、还没有载入，首次请求会自动载入。可以在设置里打开语音回应，选择当前伙伴的音色，再点「日常」「安慰」或「好消息」试听。只打字时不需要开启麦克风。默认连续空闲 600 秒会释放模型，之后可以继续对话。

模型安装检查通过后，`engines/use-local` 让启动脚本在自动模式下优先使用本机配置。保留已有的 `.env`。本机模式出错会显示错误，不会自行把内容切到云端。若明确想使用原有的云端配置，先退出正在运行的服务，再运行 `.\scripts\start_all.ps1 -Mode cloud -Open`。该次运行会按配置将所需的对话、音频等交给对应服务。诊断时可查询 [运行状态](http://127.0.0.1:8000/api/health)。

## 试着和伙伴相处

输入框里的地球用于单次[联网查证](KNOWLEDGE.md)，不需要给语音或对话模型配置云端密钥。关闭建议后，普通对话保持离线。明确提出查资料时仍会弹出确认入口。主动打开原文链接会访问相应网站。

本机服务就绪后可以直接打字。开启语音回应后，口型和部分表情会跟着实际播放的声音变化。每位伙伴能选自己的音色。麦克风只在你主动启用语音输入后才会使用。

- 说「今天有点累，牵一会儿手，先别说话」，等对方伸手，再按住掌心。松开后手指会放松，手臂收回。拥抱时按住伸来的手臂，也可以说「来击个掌」或「碰个拳」，点对方的手。
- 在「动作册」中同样能发起互动。选好动作，等对方伸手，焦点留在同一按钮上，按空格键回应。牵手和拥抱时可以按住，放开后结束。不回应时角色会自然收手。
- 请澄整理花簪、林涧推一下眼镜、暖阳拨一下星星坠子。也可以点书房的橘猫或台灯、雨夜的收音机或晴天娃娃、海面或木桩上的玻璃浮球、湖边的风铃，再问「我刚才碰了什么」。
- 试试「你刚才在看什么」和「你刚才在做什么」。直接问这一类问题时，程序按画面实际记录回答。记录过期会说记不准。网页只保留很短时间内显示过的动作和注视目标，切换角色或场景后重置。房间信息以有限的物件、动作和状态代号随本机请求发送，不使用摄像头或屏幕识别。
- 「这里你最喜欢什么」让伙伴说说自己会留意的细节。「带我看看你喜欢的角落」也允许短暂移动视点。伙伴说出当前场景里能找到的物件时，镜头会跟着目光稍稍转向，约 6 秒后回来。拖动画面或继续聊天可以打断。在全身、减少动态和静止模式中不自动运镜。
- 在书房说「把台灯调暗一点，不用说话」或「帮我把台灯调亮一点」。这只控制页面里的灯。切换到其他场景再回来会恢复默认亮度。
- 说「只想说说，不用给建议」可让对方少说一点。「正常聊吧」恢复交谈。「这句只用文字」只对本轮有效。「只用文字」会让后续对话暂时保持静音。说「恢复语音」可以解除这项偏好，仍以页面的声音开关为准。说「记住，以后我说‘靠岸’，就陪我看海，别说话」可约定一个暗号。在手账中删除对应记忆就能解除。
- 切换伙伴沿用当前对话。三人各有自己的措辞、音色、目光和动作习惯。模型没有人类意识或情感，可能误会话意或记错细节。可以直接告诉它「刚才你理解错了」。

## 模型与来源

| 用途 | 权重与运行方式 | 本机位置 |
| --- | --- | --- |
| 对话 | [Qwen3.5-9B](https://huggingface.co/Qwen/Qwen3.5-9B) 的 [Unsloth Q5_K_M 量化](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF)，用 [llama.cpp](https://github.com/ggml-org/llama.cpp) CUDA 推理，默认 8192 上下文，关闭思考文本 | `engines/chat` 与 `engines/llama` |
| 语音合成 | [Qwen3-TTS-12Hz-1.7B-Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base)，用 [faster-qwen3-tts](https://github.com/andimarafioti/faster-qwen3-tts) 和[角色声线](data/voice_cast/cast.json)实时生成单声道 24 kHz 语音 | `engines/actors` |
| 声线设计 | [Qwen3-TTS-12Hz-1.7B-VoiceDesign](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) 生成候选声音，日常对话无需加载这套权重 | `engines/design`，选装 |
| 语音输入 | FunAudioLLM 的 [SenseVoiceSmall](https://huggingface.co/FunAudioLLM/SenseVoiceSmall)，用 [sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/sense-voice/pretrained.html) 在 CPU 上处理 16 kHz 音频 | `engines/listen` |

本机推理无需购买语音包、付费 API 或录制真人声纹。模型和程序各自保留原有许可证，商用或重新分发前请按具体文件核对，包括 [SenseVoice 的模型条款](https://github.com/modelscope/FunASR/blob/main/MODEL_LICENSE)。[主程序与对话权重](scripts/local-files.json)和[语音权重](scripts/voice-files.json)分别记录固定版本、大小和校验值。

每个声线在 `data/voice_cast` 中包含三段由模型合成的单声道 FLAC。角色说话时用日常片段固定说话人的特征，并按当前这句话的语气选用日常、轻声或明快的一段作为节奏参考。合成时只读取清单中校验通过的本地片段，不接受网页提供的录音或文件路径。更换角色或试听另一种声音不会同时加载第二份合成模型。旧版若仅有 `engines/speech` 和 [CustomVoice](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice)，可以继续使用内置音色。安装新版后重新启动服务并刷新网页，旧音色编号会回到每位角色的新默认值。

程序只分析已经合成的声音来驱动嘴唇。口型校准参数在 `backend/articulation.npz`。普通聊天不需要重新训练。开发时如需复验，可在已安装 CustomVoice 的电脑上，退出服务后运行 `engines\python\Scripts\python.exe -I -X utf8 scripts\calibrate_articulation.py --generate --holdout`。它只使用固定音节短句，保留三条声音做测试，不覆盖发布参数。

## 在另一台电脑重新安装

需要 Windows x64、可用的 NVIDIA 驱动、Python 3.12 x64 和联网下载。建议预留至少 35 GB 空间，供权重、PyTorch、解压和缓存使用。在新的项目副本中执行下列命令。已部署的电脑平时无需重装。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\scripts\setup_local.ps1 -Activate
```

对话程序使用项目环境。语音推理有独立的 `engines/python`，版本见 [本机语音依赖](scripts/local-audio.txt) 和 [约束文件](scripts/local-win312.lock)。网络中断时再次运行安装命令，模型下载会保留完成的分段。如果要重新制作声线，可以为安装命令加上 `-IncludeVoiceDesign`。不要同时启动两个下载进程。

在没有其他本机推理进程的情况下，可以跳过下载，检查本地文件、依赖、GPU 对话、静音识别和三个默认音色回听。验证通过才写入本机启动标志。

```powershell
.\scripts\setup_local.ps1 -VerifyOnly -Activate
```

若需要单独排查模型文件或生成固定测试语音，使用项目 Python 运行以下命令。前两条分别检查核心文件和合成模型，最后一条会加载模型并把三段试听保存在 `outputs/voices`。

```powershell
. .\scripts\python_runtime.ps1
$App = Get-FeelingRuntime -Project (Get-Location).Path
if ($App.Path) { $env:PYTHONPATH = $App.Path }
& $App.Python -X utf8 scripts\fetch_local.py --verify downloads chat listen
& $App.Python -X utf8 -m scripts.fetch_voices --verify
& $App.Python -X utf8 -m scripts.check_local --output outputs\voices
```

## 运行和数据

- 访问地址默认只绑定 `127.0.0.1`。保留这个地址。聊天和手账接口没有多人账户隔离。模型服务另用本机临时端口与进程专用凭据。
- 页面在本机模式下只走本机语音识别。麦克风音频送给本机服务做识别。程序不会保存输入录音文件，提交的文字会进入聊天记录。SQLite 默认位于 `data/feeling_agent.db`，是普通数据库文件，请妥善保管。
- 启动前可选 `LOCAL_IDLE_SECONDS`、`LOCAL_CONTEXT`、`TTS_ENABLED` 和 `ASR_ENABLED`。缩短上下文可以给渲染留出更多显存。若实时帧率偏低，在场景菜单里切到流畅模式，仍可用「保存 4K」单独渲染静帧。
- 若提示缺少权重，先退出服务，执行安装或校验。若提示显存不足，先检查是否有重复服务，再关闭其他正在使用显卡的任务，重新启动。在浏览器中没有声音时，先点试听，检查标签页静音、扬声器和浏览器对当前站点的播放权限。

## 用临时数据验证

先退出常用服务，以免显存重复占用。在项目目录新开一个 PowerShell 窗口启动临时服务。关闭这个窗口后临时聊天和手账即消失。

```powershell
$env:DB_PATH = ":memory:"
.\scripts\start_all.ps1 -Port 18766 -Mode local
```

另一个窗口中用 Node.js、Playwright 和已安装的 Chrome 运行 `node tests/local-company.cjs --speech --dialogue --hands --room`。它会用真实权重生成测试台词、播放试听以及检查静默、牵手、松开、表情、切换场景、中断和外部网络请求。测试启动前会确认服务器使用临时数据。无需使用真人麦克风。

### 等待和打断

模型空闲释放后，下一次使用需要重新装载。打字时客户端可以发送预热信号，不会发送草稿。文字出现后还需合成和缓冲语音。长对话的摘要会等对话停顿后再整理。说话或打字提交新的一句会中断旧回复。语音进程出现可识别的显卡错误时，首段声音发出前可以换进程重试一次，播放中途不会把已经读过的内容从头重播。

支持设备内存检测且内存充足的桌面浏览器可保留本次打开过的角色和房间，换回时直接使用，关闭页面后释放。第一次进入需要准备模型、材质和着色器。较低配置设备可以在场景菜单里关闭 4K 超清，保留 4K 静帧导出。

本机对话的数据库新增 `response_goal`、`response_beat` 两列，记录已生成回复的意图和计划动作。被打断的动作可能没有完整显示。旧记录的两列留空。打开旧数据库时自动补列，导出会包含这些字段。网络结果暂存在本地内存，确认的查询词、写进对话的消息也会和其他聊天内容一起保存在本机。
