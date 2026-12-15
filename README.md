<div align="center">

# ⚡ FLOP Autofarm

**FLOP 测试网全自动小工具：领水 → 选矿工 → 跑推理会话 → 结算 / 退款 → 自动循环**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](#contributing)
[![GitHub stars](https://img.shields.io/github/stars/duoduoliuping/flop-autofarm?style=social)](https://github.com/duoduoliuping/flop-autofarm/stargazers)

[English](README.en.md) · 如果这个项目帮到了你，点一下右上角的 **Star ⭐** 就是最大的支持。

</div>

> ⚠️ **仅用于 FLOP 测试网。** 测试币没有价值，也不能兑换成主网资产。请只使用自己的钱包，遵守 FLOP 官方规则和接口速率限制，不要拿它去刷水或做任何滥用行为。本项目为非官方社区项目，与 FLOP Labs 无关，不保证任何收益或空投。

---

## ✨ 它能做什么

这套脚本把 FLOP 测试网上的重复操作串成了一个自动循环：

```
        ┌──────────────┐
        │  faucet 领水 │
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │ 挑选实时 offer│  ← 便宜的 escrow / 新鲜报价 / 矿工可用
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │ 官方 CLI 会话 │  ← @flop-labs/cli session run
        └──────┬───────┘
               ↓
        ┌──────────────┐
        │ 结算 / 退款   │  ← 超时 channel 自动 refund
        └──────┬───────┘
               ↓
           等待下一轮
```

### 内置能力与保护措施

- **本地签名**：私钥只在本机使用，助记词 / keystore 不会发给任何服务器。
- **voucher 查询**：`probe` 和 `vouchers` 会通过 FLOPScan 查询当前地址的 Agent Vouchers。
- **矿工历史评分**：记录本机每个矿工的成功 / 失败次数；连续失败的矿工会进入冷却，避免反复踩同一个坑。
- **自动后退（backoff）**：遇到 429 会遵守 `Retry-After`，不会硬刷接口。
- **费率保护**：手续费倍率超过阈值（默认 50x）时跳过本轮开单。
- **已提交保护**：如果一次会话失败但余额已经明显减少，视为 channel 已提交，立即停止重试，避免继续烧手续费。
- **自动退款**：每次消费前检查 open channel，到期后自动提交 `computeChannel.timeout`。
- **单实例锁**：避免不小心同时跑两个 farm 进程。
- **日志**：控制台和 `logs/*.log` 都可以回溯每一轮发生了什么。

## 🚀 快速开始

### 1. 环境要求

- Node.js **22+**。还没装的话：打开 [nodejs.org](https://nodejs.org/zh-cn)，下载 LTS 安装包，双击安装，重开终端后运行 `node -v`，确认版本不低于 `v22`。
- 一个 FLOP 测试网的 **sr25519 钱包 keystore**（可以让下面的 `keygen` 帮你生成）。
- 建议用一个专门的测试钱包，不要使用存放真实资产的钱包。
- 需要会用一点终端；完全不想碰终端的话，把仓库交给能运行命令的 AI 编程助手，让它按本 README 配置。

### 2. 安装

```bash
git clone https://github.com/duoduoliuping/flop-autofarm.git
cd flop-autofarm
npm install
```

### 3. 创建或导入 keystore

先设置一个本机密码（不要提交到 Git）：

```powershell
# PowerShell
$env:FLOP_PW = "a-strong-local-password"
npm run keygen
```

```bash
# macOS / Linux
export FLOP_PW='a-strong-local-password'
npm run keygen
```

`npm run keygen` 会生成一个加密的 `keystore.json` 并打印地址。想导入已有助记词，可以在 `keygen` 前设置 `FLOP_MNEMONIC`。

如果你已经有官方 CLI 生成的 keystore，也可以直接复用：

```bash
export FLOP_KEYSTORE=/path/to/your-keystore.json
```

### 4. 配置密码

把密码写进 `.env`（复制 `.env.example` 即可）：

```dotenv
FLOP_PW=your-password
FLOP_KEYSTORE=keystore.json
```

也可以把密码单独放在 `.flop-pw` 文件的第一行。`.env`、`.flop-pw`、`keystore.json` 都已经被 `.gitignore` 忽略。

### 5. 检查

```bash
npm run probe
npm run vouchers
npm run farm -- --dry-run
```

`probe` 会打印地址、余额、手续费倍率、faucet 状态、voucher 和 open channel；`vouchers` 可以单独查询 Agent Vouchers；`--dry-run` 只做检查，不会真正领水或开单。

### 6. 跑起来

```bash
# 领一次
npm run claim

# 观察 faucet，直到打开或超时
npm run claim -- --watch

# 24/7 主循环
npm run farm
```

常用选项：

```bash
npm run claim -- --async          # 走异步队列并轮询回执
npm run claim -- --watch --minutes 90
npm run refund                    # 退掉已到期的 channel
npm run refund -- --watch         # 持续检查并退款
npm run probe -- --json           # 给其他脚本消费的 JSON 输出
npm run vouchers -- --json        # voucher 余额 JSON
npm run vouchers -- --address 5... # 查询任意地址的 voucher
```

后台运行可以用 `pm2`、`systemd` 或 Windows 任务计划程序，例如：

```bash
npx pm2 start scripts/farm.mjs --name flop-farm
npx pm2 logs flop-farm
```

## ⚙️ 配置

所有配置都可以通过环境变量或 `.env` 设置，优先级：**真实环境变量 > `.env` > 默认值**。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `FLOP_PW` | — | keystore 密码 |
| `FLOP_KEYSTORE` | `keystore.json` | 加密 keystore 路径 |
| `FLOP_PW_FILE` | `.flop-pw` | 从文件读取密码（当 `FLOP_PW` 未设置时） |
| `FLOP_MNEMONIC` | — | 助记词模式；可用于 `claim` / `probe` / `refund`，`farm` 需要 keystore |
| `FLOP_INDEXER_URL` | `https://flopmesh.com` | offer / miner 索引器 |
| `FLOP_LOG_DIR` | `logs` | 日志目录 |
| `MAX_ESCROW` | `9` | 单次会话最大托管 FLOP |
| `MIN_BALANCE` | `0.7` | 低于该余额时不尝试消费 |
| `BALANCE_RESERVE` | `0.15` | 开单时预留的余额 |
| `CLAIM_GAP` | `180` | 两次领水请求的最小间隔（秒） |
| `DAILY_WAIT_HOURS` | `24` | 成功领水后等待下一轮的小时数 |
| `SPEND_ATTEMPTS` | `20` | 一轮中最多尝试多少次开单 |
| `SPEND_INTERVAL` | `30` | 没有合适 offer 时的等待秒数 |
| `OFFER_MIN_GAP` | `15` | 两次失败会话之间的等待秒数 |
| `MAX_FEE_MULTIPLIER` | `50` | 手续费倍率上限 |
| `MAX_TOKENS` | `128` | 会话最大输出 token |
| `SESSION_TIMEOUT` | `540` | 单次会话超时（秒） |
| `REFUND_BEFORE_SPEND` | `1` | 设为 `0` 可关闭消费前退款检查 |
| `MINER_FAILURE_COOLDOWN` | `7200` | 矿工首次失败后的冷却秒数（连续失败会翻倍） |
| `MINER_MAX_COOLDOWN` | `43200` | 矿工冷却上限（秒） |
| `PROMPT` | `Summarize Merkle proofs in two sentences.` | 推理会话使用的提示词 |

## 🔐 安全说明

- 不要提交 `keystore.json`、`.env`、`.flop-pw`、`logs/`。仓库的 `.gitignore` 已经默认忽略它们。
- 这个仓库不会上传你的私钥；签名在本地完成，keystore 只由官方 CLI 读取。
- 建议单独创建一个测试钱包，只放测试网 FLOP，不要把主网钱包导入进来。
- 如果怀疑 keystore 或密码泄露，立刻换一个新钱包；测试网也一样，不要复用旧地址。
- 不要修改脚本绕过 faucet 的冷却、队列或 IP 限流。

## 🧰 常见问题

| 现象 | 处理 |
| --- | --- |
| `faucet_busy` / `503` | faucet 队列满或余额低，脚本会自动重试，能做的只有等 |
| `rate limited, sleep ...` | 正常限流，脚本会遵守 `Retry-After` |
| `fee multiplier ... skip spend` | 链上手续费倍率过高，脚本会等下一轮，避免烧币 |
| `no affordable fresh offer` | 当前没有满足价格 / 有效期 / 容量的 offer，稍后重试 |
| `indexer HTTP 503` | 区块浏览器索引器临时不可用；`farm` 会记录并继续，`refund` 需要稍后重试 |
| `voucher query failed` / `explorer HTTP 503` | FLOPScan 索引器暂时不可用；稍后重试，不影响 farm 主循环 |
| `Keystore password missing` | 设置 `FLOP_PW`，或把密码写到 `.flop-pw` 第一行 |
| `@flop-labs/cli is not installed` | 在仓库目录执行 `npm install` |
| `EBADENGINE` 警告 | 请升级到 Node 22 或更高版本 |

## 🗂️ 目录结构

```
flop-autofarm/
├── scripts/
│   ├── claim.mjs      # 单次 / watch 领水
│   ├── farm.mjs       # 24/7 主循环
│   ├── refund.mjs     # 退款已到期的 channel
│   ├── probe.mjs      # 钱包 / 链 / faucet 状态检查
│   ├── vouchers.mjs   # 查询 Agent Vouchers
│   └── keygen.mjs     # 生成加密 sr25519 keystore
├── lib/
│   ├── wallet.mjs     # keystore / mnemonic 加载
│   ├── faucet.mjs     # 领水接口封装
│   ├── chain.mjs      # RPC / 余额 / 手续费
│   ├── offers.mjs     # offer 选择
│   ├── miner-history.mjs # 本机矿工成功 / 失败记录与评分
│   ├── vouchers.mjs   # FLOPScan voucher 查询
│   └── channels.mjs   # open channel 检查与退款
├── .env.example
└── package.json
```

## 🤝 参与贡献

欢迎提 Issue 和 PR：

1. Fork 这个仓库；
2. 新建分支：`git checkout -b feature/your-change`；
3. 提交改动并写清楚动机；
4. 发起 Pull Request。

发现问题时，请尽量附上脱敏后的日志（不要包含 keystore、密码、完整助记词或私钥）。

## ⭐ Star

如果这套自动化帮你省了时间，或者你只是想看它继续更新，欢迎点个 Star。Star 越多，这个仓库越容易被其他在 FLOP 测试网上折腾的人发现。

## 📄 License

[MIT](LICENSE)
