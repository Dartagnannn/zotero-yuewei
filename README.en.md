<div align="center">

<img src="src/content/icon.svg" width="64" height="64" alt="Yuewei Logo" />

# Yuewei · Zotero Paper Assistant

**A quiet, focused reading sidebar for Zotero 10**

Full-text paper discussions without silent truncation · Clickable citations for passages and figures (with native PDF2zh bilingual support) · Automatic vault saves using your own Obsidian template

<p>
  <a href="https://github.com/Dartagnannn/zotero-yuewei/releases"><img src="https://img.shields.io/badge/Release-v0.2.3-196553?style=flat-square" alt="Release v0.2.3" /></a>
  <img src="https://img.shields.io/badge/Zotero-10-CC2936?style=flat-square" alt="Zotero 10" />
  <a href="https://github.com/Dartagnannn/zotero-yuewei/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Dartagnannn/zotero-yuewei/ci.yml?style=flat-square&label=CI" alt="CI Status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-2563EB?style=flat-square" alt="MIT License" /></a>
  <a href="PRIVACY.md"><img src="https://img.shields.io/badge/API-BYOK_%C2%B7_No_Proxy-0F766E?style=flat-square" alt="BYOK No Proxy" /></a>
</p>

<p>
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

<p>
  <a href="#quick-start">Quick Start</a> ·
  <a href="#how-a-paper-session-works">Reading Workflow</a> ·
  <a href="#from-discussion-to-obsidian-notes">Obsidian Notes</a> ·
  <a href="#themes--everyday-details">Themes &amp; Details</a> ·
  <a href="#privacy-data--boundaries">Privacy &amp; Scope</a> ·
  <a href="#build-from-source">Build from Source</a>
</p>

</div>

---

<table>
  <tr>
    <td width="335" align="center" valign="top">
      <img src="docs/screens/reading-public.webp" width="315" alt="Yuewei sidebar in Zotero showing paper discussion and clickable source citations" />
    </td>
    <td valign="top">
      <h3>Why Yuewei?</h3>
      <p>
        Most Zotero AI plugins feel like button-heavy chat wrappers bolted onto your library: toolbars eat into the reading pane, summaries boil down to <em>"This paper proposes X and achieves SOTA"</em>, page numbers don't take you back to the text, and once you close Zotero you still have to copy everything into Obsidian by hand.
      </p>
      <p>
        Yuewei follows <strong>Occam's razor</strong> and <strong>Less is more</strong>. The only thing permanently on screen is the follow-up box. Reading tasks and note actions stay tucked away until you need them, leaving the sidebar for the paper and your thinking.
      </p>
      <ul>
        <li><strong>Reads like a mentor at your desk</strong>: Skip one-line filler summaries. Work through a paper via four structured lenses—problem framing, a 40-minute reading plan, experimental &amp; ablation audit, and a blunt reviewer critique.</li>
        <li><strong>Full text, never silently truncated</strong>: Sends the extracted PDF text page by page with your full conversation history. Click a citation in an answer to jump to the verified PDF page and highlight the source passage when it can be matched reliably.</li>
        <li><strong>Native PDF2zh bilingual targeting</strong>: When a paper has a PDF2zh side-by-side translation attached (<code>*.compare.pdf</code>), Yuewei verifies the edition automatically and jumps straight to the Chinese column—without dropping your active thread.</li>
        <li><strong>Built for Zotero + Obsidian</strong>: Continuously saves the discussion to a single <code>AI 精读</code> child note, then synthesizes a clean final note using your own Obsidian <code>.md</code> template and automatically saves it to your connected local vault.</li>
        <li><strong>Bring your own API</strong>: No accounts, subscriptions, or proxy servers. Works with any OpenAI Chat Completions–compatible endpoint (cloud or local), with inline model/reasoning-effort switching and optional voice drafting.</li>
      </ul>
    </td>
  </tr>
</table>

> [!NOTE]
> Yuewei's interface labels and default prompts are currently in Simplified Chinese. On-screen Chinese labels are included alongside English descriptions below so you can navigate easily, and you can steer response language or research focus anytime in **Reading Preferences (`补充阅读偏好`)**.

## Quick Start

1. **Install the XPI**
   Download **`yuewei-0.2.3.xpi`** from [Releases](https://github.com/Dartagnannn/zotero-yuewei/releases). In Zotero 10, open **Tools → Plugins**, click the gear icon, choose **Install Plugin From File…**, and select the file.
2. **Connect your own API**
   Open **Tools → `阅微 · API 设置`** (or click the settings icon at the top right of the sidebar). Enter any **OpenAI Chat Completions–compatible** base URL and API key (for example `https://api.deepseek.com/v1`, OpenAI, OpenRouter, or a local server such as `http://127.0.0.1:11434/v1`; leave the key blank for unauthenticated local endpoints). Click **Fetch Models (`获取模型`)** to pick from the searchable list—or enter a model ID manually—run **Test Connection (`测试连接`)**, then click **Save (`保存设置`)**.
3. **Open a paper and start discussing**
   - Right-click any library item with a downloaded PDF and pick **Pre-read (`论文预读`)**, **Reading Guide (`精读导航`)**, **Experiment Audit (`实验分析`)**, or **Reviewer Critique (`审稿人视角`)**.
   - Or open the sidebar anytime via the **Yuewei (`阅微`)** button in Zotero's top-right tab bar or the **PDF reader toolbar**.

> [!TIP]
> **In-place upgrades keep everything intact**: Yuewei uses a fixed plugin ID. Installing a newer `.xpi` from Releases preserves your API settings, Obsidian template, and every paper's conversation history.

---

## How a Paper Session Works

Suppose you're presenting a new method paper at tomorrow's lab meeting: first you decide whether it deserves a deep read, then you spend 40 focused minutes on the parts that matter, verify whether the ablations actually support the claims, anticipate tough questions, and leave with clean notes. Yuewei's four tasks follow that exact flow.

### 1. Four reading lenses—no filler summaries

Pick a starting point from the item context menu or the **Reading Tasks (`阅读任务`)** menu at the top of the sidebar:

| Reading Task | When to use it | What you actually get |
| :--- | :--- | :--- |
| **Pre-read** (`论文预读`) | Just downloaded a PDF and deciding whether to go deeper | Skips section-by-section paraphrasing and answers four root questions in full: **what problem it targets, why it matters, how prior work tackled it and where it fell short, and what this paper genuinely changed**—ending with a cohesive big picture. |
| **Reading Guide** (`精读导航`) | You only have 40 minutes before a meeting | Picks the **3–5 concrete sections, tables, or figures** worth your time, lays out a reading order and time budget, gives you a check question for each stop, and notes what can safely be skimmed. |
| **Experiment Audit** (`实验分析`) | Checking whether the numbers actually back up the claims | Breaks down the key experiments, controls, variables, and metrics; audits ablations to separate **"module included"**, **"helped"**, and **"proven indispensable"**; and flags missing ablations or confounders. |
| **Reviewer Critique** (`审稿视角` / `审稿人视角`) | Critical reading, finding research gaps, or prepping for Q&A | Drops the praise and raises pointed questions across **Novelty, Method, Experiment, Generalization, and Limitation**, pointing to the exact sections or tables to verify against the paper. |

### 2. Clickable citations & native PDF2zh bilingual targeting

When a claim or ablation table looks suspicious, follow up directly: *"Did the training hyperparameters also change when this module was removed? Quote the exact sentence and page number."*

- **Click a Chinese claim to see the passage behind it.** For example, clicking “权重共享” (weight sharing) in a saved answer scrolls to and briefly highlights the Chinese sentence about sharing a single weight matrix. New answers can link the claim itself. If several passages fit, Yuewei opens the verified section or page.
- **Clickable section, figure, and table numbers**: Reopen a discussion to resolve references such as `§3.4`, `§5.3–5.4`, `Figure 2`, `图 2`, and `表 1` against the PDF. Each end of a range has its own link. A bold term can also be clicked when its clause points to a single verified section.
- **Figure and table links prioritize captions**: Yuewei resolves numbered references against reliable captions and targets nearby figure regions when their association is clear. Otherwise, it navigates to a verified caption or page.
- **Native PDF2zh side-by-side detection**: If the same Zotero item includes a PDF2zh bilingual comparison attachment (such as `paper.compare.pdf` or `paper.crop_compare.pdf`), Yuewei verifies the total page count and cross-checks multi-page bilingual text probes to confirm both PDFs are the same edition. Once verified, clicking a citation **opens the comparison PDF and targets the Chinese column directly**. If the files don't match, it safely falls back to the original PDF.
- **Switch PDFs without losing context**: Jumping from the original PDF to a bilingual comparison attachment keeps your current discussion attached in the sidebar.

### 3. Follow-up built for long-form reading

- **Full text + complete history on every turn**: Sends the extracted full text of the local PDF along with every prior turn—no lossy RAG chunking.
- **Readable math & non-hijacking streaming**: Bundled `markdown-it` and `KaTeX` render Markdown, horizontally scrollable tables, and inline/display LaTeX equations. While a long answer streams in, you can stay scrolled up checking a derivation—new text appends quietly below without yanking your viewport to the bottom.
- **Honest guardrails**: Prompts explicitly separate paper facts, external background, and inference; the model is instructed never to guess page numbers when reliable pagination is unavailable, and never to claim it saw figure pixels.
- **Continuous auto-save & interrupt recovery**: Progress writes to disk periodically (with atomic temp files and `.bak` backups). Clicking Stop keeps everything received so far; if Zotero crashes or restarts mid-stream, reopening the same PDF restores the last saved state and marks the interruption so you can pick right back up.

---

## From Discussion to Obsidian Notes

Keeping a messy working transcript and writing a clean vault note are two different jobs—Yuewei separates them cleanly:

- **Automatic `AI 精读` child note preserves the process**
  Under writable library items, Yuewei maintains a single **`AI 精读`** child note per PDF, syncing every turn, model name, and status. It tracks the note via an internal Zotero relation (`dc:source`), so renaming the note or restarting after a crash never creates duplicate notes. Discussions on standalone PDFs or read-only libraries save locally and still support follow-ups and Markdown export.
- **Synthesize Notes (`整理笔记`) writes into your own Obsidian template**
  No need to adapt your vault to a rigid plugin layout:
  1. Open **Settings → Reading Preferences & Note Template (`阅读偏好与笔记模板`)**. Click **Import `.md` (`导入 .md`)** to load an existing template (`.md` / `.markdown`, UTF-8 or UTF-16, up to 1 MB), or paste and edit it directly, then save. Leave it blank to use the built-in 10-section academic structure. You can also set custom **Reading Preferences (`补充阅读偏好`)** here—such as your research domain or preferred output language.
  2. In **Settings → Obsidian Connection (`Obsidian 连接`)**, select a vault or a note folder within it. On first initialization, Yuewei reads Obsidian's local configuration. If exactly one valid vault is found and it already contains a `10_文献` directory, Yuewei connects to that directory automatically. You can change the destination or disconnect in Settings at any time.
  3. Expand **Notes & Export (`笔记与导出`)** at the bottom of the sidebar and click **Synthesize Notes (`整理笔记`)**. The model combines the full paper and all discussion turns into your template, keeping reported facts separate from your inferences and open questions. When generation completes, Yuewei saves a plain UTF-8 Markdown file to the connected vault and displays its path.
  4. If no vault is connected, click **Connect Obsidian (`连接 Obsidian`)** below the synthesized note, choose a folder, then click **Write to Obsidian (`写入 Obsidian`)**. Failed writes can be retried. A note with the same title and contents reuses its existing file. Different contents use a numbered filename such as `Title (2).md` to avoid overwriting existing notes. You can still use **Export `.md` (`导出 .md`)** to choose any destination manually.
  > Exporting during a regular Q&A exports the full turn-by-turn transcript. You can also click **Save as Note (`另存笔记`)** to create a separate Zotero child note, or **Copy Answer (`复制回答`)** to copy only the latest reply.

<details>
<summary>Example template: ready-to-paste Obsidian lab-meeting template</summary>

```markdown
---
type: paper
tags: [lab-meeting]
---

# Paper Title

## What problem does this paper solve?
Summarize the task, core approach, and operating assumptions in 2–3 sentences.

## Which experiment best supports the contribution?
List the claim, baseline/control, and result, with verifiable PDF page numbers or table IDs.

## What do I still want to verify?
Separate reported facts from inferences made during discussion. Note one concrete follow-up experiment or check.
```

</details>

---

## Themes & Everyday Details

Reading dense papers is demanding enough without staring at a dreary sidebar. The full release bundles six themes—**Yuewei Default (`阅微原色`)**, **Asuka (`明日香`)**, **Shinji (`碇真嗣`)**, **Rei (`绫波丽`)**, **Spider-Man (`蜘蛛侠`)**, and **Doctor Strange (`奇异博士`)**. Switching themes in **Settings → Appearance (`主题外观`)** updates the header artwork, full-canvas ambient wash, subtle motif, and accent controls together—with layered glass surfaces, spring transitions, Light/Dark adaptation, and full support for system reduced-motion preferences (plus a manual motion toggle).

![Yuewei Default and five character themes in the sidebar](docs/screens/themes-full.webp)

> To swap in your own banner artwork or review artwork scope and rights, see [ARTWORK.md](ARTWORK.md).

**Small touches you'll notice every day:**

- **Switch models & reasoning effort inline**: Right below the composer, switch models, refresh the upstream model list, or change `reasoning_effort` (`Auto`, `None`, `Minimal`, `Low`, `Medium`, `High`, `XHigh`) for the next turn without losing context—for instance, pre-reading with a fast model and switching to a reasoning model to dissect equations or ablations. Leave it on **Auto (`推理：自动`)** if your model doesn't support the parameter.
- **Voice drafting for long questions**: Configure a speech-to-text endpoint independently under **Settings → Voice Input (`语音输入`)**. Built-in presets cover **DeepSeek ASR**, **DeepSeek (Codex++ local bridge)**, **Groq**, **OpenAI**, and **Local compatible servers**, alongside a **built-in sample audio test (`用内置样音测试`)** so you can verify your setup without a microphone. Click the mic to start and stop; transcripts append into your draft box so you can fix technical terms before sending.
- **Keyboard & layout polish**: Drag the sidebar divider to resize (`320–720 px`, persisted across sessions). Press `Enter` to send, `Shift + Enter` for a new line, `Esc` to close open menus, and arrow keys to move across menu items.

---

## Privacy, Data & Boundaries

Clear boundaries upfront—no surprises when you use it:

| Area | Details |
| :--- | :--- |
| **No proxy servers** | Yuewei has no accounts, telemetry, or relay servers. Paper text, reading preferences, templates, conversation history, and questions go directly to your chosen chat API; recordings go only to your configured transcription API. Providers may bill by usage. See [PRIVACY.md](PRIVACY.md). |
| **Keys & local storage** | Chat and voice API keys are stored per endpoint URL in Zotero's native password manager, allowing separate keys for different API prefixes on the same domain. Local sessions and `.bak` backups live in `<Zotero Data Directory>/yuewei/conversations/`. The Obsidian destination is stored in local Zotero preferences, and synthesized notes are written directly to the selected local folder. Zotero child notes follow library sync settings, so notes in shared group libraries may be visible to group members. |
| **Reading boundaries** | Reads the text layer of locally downloaded PDFs (table text and figure captions are included; **figure pixels are not sent**). OCR scanned PDFs first. If full text + history exceeds a model's context window, switch to a larger-context model—Yuewei **never** silently truncates papers. |
| **Compatibility & updates** | Supports **Zotero 10**. Starting with 0.2.2, Zotero can periodically check for and install compatible releases when automatic plugin updates are enabled. Users of 0.2.1 or earlier need to install the latest XPI once to start receiving updates. See the [changelog](CHANGELOG.md). |

---

## Build from Source

Building requires **Python 3.9+**; running unit tests requires **Node.js 22+**. Runtime dependencies (`markdown-it`, `KaTeX`) are already bundled—no `npm install` needed.

```sh
# Build the full Zotero package -> dist/yuewei-0.2.3.xpi
python scripts/build.py

# Run core, theme, and per-endpoint key isolation tests
npm test

# Build and byte-verify the source archive, Release XPI, and SHA-256 checksums
python scripts/package_release.py
```

See [docs/RELEASING.md](docs/RELEASING.md) for full packaging, checksum verification, and release steps.

---

## License & Notices

Original software and documentation are licensed under the **MIT License** to the extent the contributors hold the applicable rights. Rights to third-party character names, likenesses, and trademarks belong to their respective owners.

[License (LICENSE)](LICENSE) · [Theme Artwork Notes (ARTWORK.md)](ARTWORK.md) · [Third-Party Notices](src/THIRD_PARTY_NOTICES.md)
