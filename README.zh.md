# Academic Sources（LearnHarness 学术来源插件）

[English](README.md) · [Русский](README.ru.md) · **中文** · [Español](README.es.md)

把真实的学术论文附加到你的下一条消息。Academic Sources 会用低成本模型规划检索，查询你启用的来源，去掉重复条目，并把论文正文作为课程来源附加——让智能体依据原始文献回答，而不是凭记忆猜测。

支持 **Wikipedia、arXiv、PubMed、DOAJ、Semantic Scholar 和 OpenAlex**，每个来源可单独开关。

![Academic Sources 实际效果：配置来源、查看输入框上方的进度条、论文自动附加](assets/academic-sources-demo.gif)

## 功能

- **规划检索** — 通过 LearnHarness 的 *Cheap* 模型槽位，把请求拆成 1–10 个具体检索主题。
- **只查已启用的来源** — 每个来源都有自己的开关，选择会原样传给后端。
- **跨来源去重** — 同一篇论文从 arXiv 和 Semantic Scholar 返回时，按 DOI 或“规范化标题 + 第一作者”合并。
- **附加干净的 Markdown** — 每篇论文一个文件，可选拆分为引言与各章节，并在消息中引用这些文件。
- **显示进度** — 输入框上方显示紧凑进度条：`Planning search…` → `Searching arXiv…` → `arXiv: 3 article(s)` → `Preparing 3 files…`。
- **如实报告部分失败** — 某个来源不可用而其他来源正常时，仍会附加论文，并显示简短提示 `arXiv unavailable — searched Wikipedia`（悬停可看完整错误）。
- **不泄露隐私** — 只向公开 API 发送检索词，无需账号。

## 安装

需要 **LearnHarness 0.9.1+**，并配置好 **Cheap** 模型槽位（仅用于规划检索）。

### 从 Release 安装（无需构建）

从[最新 Release](https://github.com/FGJ666/academic-sources-plugin/releases/latest)下载 `academic-sources-0.2.1.zip`，解压到插件目录：

```bash
unzip academic-sources-0.2.1.zip -d "<插件目录>/academic-sources/dist"
```

### 从源码构建

```bash
git clone https://github.com/FGJ666/academic-sources-plugin.git
cd academic-sources-plugin
npm ci
npm run build
node scripts/install-plugin-local.mjs "<插件目录>"
```

重启 LearnHarness（Cmd+Q 后重新打开），在 **Settings → Community plugins** 中启用 **Academic Sources**。

## 使用

1. 在 **Settings → Community plugins** 中启用插件。
2. 在聊天中打开附件菜单（回形针），点击 **Academic Sources…**。
3. 为当前聊天开启功能并选择来源。
4. 发送问题。输入框上方会运行进度条；结束后论文文件会被附加并在消息中引用。

### 设置

| 设置 | 范围 | 默认 | 含义 |
| --- | --- | --- | --- |
| Enable Academic Sources | 开/关 | 关 | 为当前聊天启用插件 |
| Minimum searches | 1–10 | 1 | 规划器产生的最少检索主题数 |
| Maximum searches | 1–10 | 3 | 规划器产生的最多检索主题数 |
| Articles per search | 1–5 | 1 | 每个主题、每个来源保留的结果数 |
| Deconstruct files | 开/关 | 开 | 将论文拆分为引言与章节 |
| Timeout | 30–600 秒 | 300 秒 | 规划与所有来源请求的总预算 |
| Enabled sources | 独立开关 | Wikipedia | 查询哪些 API |
| Source mirrors | 文本 | 空 | 可选的自定义 API 基址 |

至少需要保持一个来源启用。

## 来源

| 来源 | 适用领域 | API | 说明 |
| --- | --- | --- | --- |
| **arXiv** | 物理、计算机、数学、生物预印本 | `export.arxiv.org/api/query`（HTTPS） | Atom XML；检索词会发送到 arXiv |
| **Wikipedia** | 背景概念与定义 | MediaWiki API | 纯文本摘要，过滤消歧义页 |
| **PubMed** | 生物医学文献 | NCBI E-utilities | 两步：检索 + 获取；仅摘要 |
| **DOAJ** | 开放获取期刊 | DOAJ API v2 | 书目元数据与摘要 |
| **Semantic Scholar** | 带引用上下文的 CS/AI 论文 | Graph API | 可能限流；表现为来源警告而非整体失败 |
| **OpenAlex** | 跨学科开放获取论文：经济学、化学、预印本（SSRN、NBER、ChemRxiv、bioRxiv） | OpenAlex API | 免费、无需密钥；仅保留有开放获取全文链接的论文 |

每个来源请求有 30 秒超时；整个检索受 **Timeout** 限制。

## 故障排查

**“Could not prepare submission (Academic Sources): …”** — 消息会指出失败的来源和原因，例如 `arXiv returned HTTP 500`。临时 API 错误通常重试即可。

**“No readable articles matched from any enabled source (…)”** — 所有已启用来源都失败或没有结果。括号中列出每个来源的结果。请细化请求、启用更多来源，或稍后重试。

**“The query planner did not finish (stopReason: …)”** — Cheap 槽位失败或超时。减少最大检索数，或检查模型可用性。

**检索时没有进度条** — 进度条插入在输入框上方。若缺失，说明插件在此窗口未激活，请重启 LearnHarness。

## 开发

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest，161 个测试
npm run build       # esbuild 打包到 dist/
```

安装结构为 `<插件目录>/academic-sources/dist/`，包含 `manifest.json`、`main.js`、`backend.cjs`、`styles.css`。运行数据（论文缓存）位于同级 `data/` 目录，不进入构建产物。

## 隐私

- 检索词发送到每个已启用来源的公开 API。
- 论文正文写入本地 `data/sources/` 并附加到消息。
- 无需账号、API 密钥或遥测。

## 许可证

GNU Affero General Public License v3.0 或更高版本 — 见 [LICENSE](LICENSE)。
