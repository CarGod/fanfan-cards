import { truncate } from '@/shared/utils.ts'

/**
 * Marks the selected text inside the source sentence so the eye lands on it.
 *
 * 翻翻模式的卡片也要画同一段（当初收藏时的那句原文），所以导出来共用——
 * 复制一份的结局是两处的截断长度、大小写匹配慢慢走散，而这种走散没人会发现。
 */
export function highlightInSentence(sentence: string, selection: string) {
  const text = truncate(sentence, 400)
  const index = selection ? text.toLowerCase().indexOf(selection.toLowerCase()) : -1
  if (index === -1) return text
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + selection.length)}</mark>
      {text.slice(index + selection.length)}
    </>
  )
}
