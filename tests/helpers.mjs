import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const HERE = dirname(fileURLToPath(import.meta.url))
export const FAKE_HERMES = join(HERE, 'fake-hermes.mjs')

/** 진짜 ~/.hermes를 건드리지 않도록 시험마다 빈 집을 만든다 */
export function sandboxEnv() {
  const home = mkdtempSync(join(tmpdir(), 'omh-test-'))
  return {
    HOME: home,
    OMH_HERMES_ROOT: join(home, '.hermes'),
    OMH_VILLAGE_DIR: join(home, '.hermes', 'ohmyhermes-village'),
    OMH_HERMES_BIN: FAKE_HERMES,
    OMH_NO_TIMERS: '1',
  }
}
