/** カード採点と編成探索に使うRustのコードをブラウザ向けのリリース版WASMにビルドする */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// 呼び出し時の作業ディレクトリに依存しないよう、スクリプト位置からリポジトリルートを求める
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// CIや開発環境の明示指定を優先し、なければrustupの標準配置、PATHの順でCargoを探す
const cargoCandidates = [process.env.CARGO, path.join(homedir(), '.cargo', 'bin', 'cargo'), 'cargo'].filter(Boolean)
const cargoPath = cargoCandidates.find((candidate) => candidate === 'cargo' || existsSync(candidate))

// CIで準備済みのWASMが実際に存在する場合だけビルドを省く
const wasmPath = path.join(
  projectRoot,
  'rust/unit-optimizer-wasm/target/wasm32-unknown-unknown/release/unit_optimizer_wasm.wasm',
)
if (process.env.GAKU_NAVI_WASM_READY === '1' && existsSync(wasmPath)) {
  console.log('Using prepared optimizer WASM')
  process.exit(0)
}

if (!cargoPath) {
  throw new Error('Cargo was not found. Install Rust with rustup or set the CARGO environment variable.')
}

const cargoArguments = [
  'build',
  '--manifest-path',
  'rust/unit-optimizer-wasm/Cargo.toml',
  '--target',
  'wasm32-unknown-unknown',
  '--release',
]
// キャッシュキーを決めた後でCargo.lockが変わらないようにする
if (process.env.GITHUB_ACTIONS === 'true') cargoArguments.push('--locked')

const result = spawnSync(cargoPath, cargoArguments, { cwd: projectRoot, stdio: 'inherit' })

if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status ?? 1)
