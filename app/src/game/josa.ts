/**
 * 한국어 조사 붙이기 — "헤르이(가)" 대신 "헤르가", "필름이".
 * 받침이 있으면 앞의 것, 없으면 뒤의 것. 한글이 아닌 끝글자는 영어·숫자 읽는 소리로 어림한다.
 */
export function hasFinal(word: string | undefined | null): boolean {
  const last = String(word ?? '').trim().slice(-1)
  if (!last) return false
  const code = last.charCodeAt(0) - 0xac00
  if (code >= 0 && code <= 11171) return code % 28 !== 0
  return /[013678lmnr]$/i.test(last)
}

/** josa('헤르', '이', '가') → '헤르가' · josa('필름', '이', '가') → '필름이' */
export const josa = (word: string | undefined | null, withFinal: string, withoutFinal: string) => `${word ?? ''}${hasFinal(word) ? withFinal : withoutFinal}`

/** 조사만 — `"${제목}"${particle(제목, '을', '를')}` 처럼 따옴표 뒤에 붙일 때 */
export const particle = (word: string | undefined | null, withFinal: string, withoutFinal: string) => (hasFinal(word) ? withFinal : withoutFinal)
