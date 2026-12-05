import hljs from 'highlight.js'

// highlight.js has no C3 grammar, so here is a small one (CamelCase names are highlighted as types by the last rule)
hljs.registerLanguage('c3', (hljs) => ({
  name: 'C3',
  keywords: {
    keyword: 'fn macro module import struct union enum constset excuse alias typedef extern const var '
      + 'if else while for foreach switch case default break continue return defer catch try',
    type: 'void bool char ichar short ushort int uint long ulong usz sz float double '
      + 'String ZString CInt',
    literal: 'true false null',
    built_in: 'mem free',
  },
  contains: [
    hljs.C_LINE_COMMENT_MODE,
    hljs.C_BLOCK_COMMENT_MODE,
    hljs.QUOTE_STRING_MODE,
    { className: 'number', begin: /\b(0x[0-9a-fA-F]+|\d+(\.\d+)?f?)\b/ },
    { className: 'meta', begin: /\$[a-z_]+/ },
    { className: 'title.function', begin: /\b[a-z_][a-z0-9_]*(?=\()/ },
    { className: 'type', begin: /\b[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*\b/ },
  ],
}))

// Languages highlight.js lacks, highlighted with a close relative instead
const LANGUAGE_ALIASES = {
  hlsl: 'cpp',
}

const chunks = []

for await (const chunk of process.stdin)
  chunks.push(chunk)

const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))

// Private-use delimiters survive syntax highlighting without being tokenized.
const COPY_START = '\uE000COPY'
const COPY_END = '\uE001'
// The diff sentinels are single characters with no letters or +/- in them:
// those could be tokenized (pgsql's auto-detection highlighted "GROUP").
const DIFF_MARKER = { '+': '\uE002', '-': '\uE003' }
const DIFF_GROUP_START = { '+': '\uE004', '-': '\uE008' }
const DIFF_GROUP_END = '\uE005'
const DIFF_ROW_START = '\uE006'
const DIFF_ROW_END = '\uE007'

function escapeAttr(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function encodeCopyValue(value) {
  return Buffer.from(value, 'utf8').toString('base64')
}

function extractCopySegments(source) {
  const segments = []
  const masked = source.replace(/%%([\s\S]*?)%%/g, (_, segment) => {
    const index = segments.length
    segments.push(segment)
    return `${COPY_START}${index}${COPY_END}`
  })

  return { masked, segments }
}

// Each +/- line becomes a row (.diff-line) and each run of same-marker rows a
// group (.line-add / .line-remove). Rows and groups close after their last
// line's newline, so a group holds whole lines and hiding it leaves no blank
// line behind; on the block's last line there's no newline, so they close at
// the end.
function extractDiffLines(source) {
  const lines = source.split('\n')
  let activeMarker = null
  const masked = []

  for (const line of lines) {
    const marker = line[0]
    const isDiffLine = marker === '+' || marker === '-'
    const nextMarker = isDiffLine ? marker : null

    let prefix = activeMarker ? DIFF_ROW_END : ''
    if (nextMarker !== activeMarker && activeMarker) {
      prefix += DIFF_GROUP_END
    }
    if (nextMarker !== activeMarker && nextMarker) {
      prefix += DIFF_GROUP_START[nextMarker]
    }
    activeMarker = nextMarker

    masked.push(isDiffLine
      ? `${prefix}${DIFF_ROW_START}${DIFF_MARKER[marker]}${line.slice(1)}`
      : `${prefix}${line}`)
  }

  if (activeMarker) {
    masked[masked.length - 1] += `${DIFF_ROW_END}${DIFF_GROUP_END}`
  }

  return masked.join('\n')
}

const LEADING_DIFF_SENTINELS = new RegExp(
  `^[${DIFF_ROW_END}${DIFF_GROUP_START['+']}${DIFF_GROUP_START['-']}${DIFF_GROUP_END}` +
  `${DIFF_ROW_START}${DIFF_MARKER['+']}${DIFF_MARKER['-']}]*`
)

// highlight.js spans can cross lines (block comments, strings). The diff rows
// and groups open and close at line starts, so close every open hljs span at
// each newline and reopen it after the next line's leading diff sentinels;
// then the diff spans nest cleanly around them.
function splitSpansAtNewlines(html) {
  const open = []
  let out = ''
  let rest = html

  while (rest.length > 0) {
    const match = /<span[^>]*>|<\/span>|\n/.exec(rest)
    if (!match) {
      out += rest
      break
    }

    out += rest.slice(0, match.index)
    rest = rest.slice(match.index + match[0].length)

    if (match[0] === '\n') {
      out += '</span>'.repeat(open.length) + '\n'
      const leading = LEADING_DIFF_SENTINELS.exec(rest)[0]
      out += leading + open.join('')
      rest = rest.slice(leading.length)
    } else if (match[0] === '</span>') {
      open.pop()
      out += match[0]
    } else {
      open.push(match[0])
      out += match[0]
    }
  }

  return out
}

function highlightValue(source, languageHint) {
  if (languageHint && hljs.getLanguage(languageHint)) {
    return hljs.highlight(source, {
      language: languageHint,
      ignoreIllegals: true
    })
  }

  return hljs.highlightAuto(source)
}

function renderBlock({ language = '', code = '', placeholder = null }) {
  language = LANGUAGE_ALIASES[language] ?? language
  const { masked: copyMasked, segments } = extractCopySegments(code)
  const masked = extractDiffLines(copyMasked)
  const result = highlightValue(masked, language)
  if (masked !== copyMasked) {
    result.value = splitSpansAtNewlines(result.value)
  }

  if (segments.length > 0) {
    const finalLanguage = result.language || language || ''

    segments.forEach((segment, index) => {
      const placeholder = `${COPY_START}${index}${COPY_END}`
      const segmentResult = highlightValue(segment, finalLanguage)
      const replacement =
        `<span class="copy-target" data-copy-b64="${escapeAttr(encodeCopyValue(segment))}">` +
        segmentResult.value +
        '</span>'

      result.value = result.value.replace(placeholder, replacement)
    })
  }

  result.value = result.value
    .replaceAll(DIFF_GROUP_START['+'], '<span class="line-add">')
    .replaceAll(DIFF_GROUP_START['-'], '<span class="line-remove">')
    .replaceAll(DIFF_GROUP_END, '</span>')
    .replaceAll(DIFF_ROW_START, '<span class="diff-line">')
    .replaceAll(DIFF_ROW_END, '</span>')
    .replaceAll(DIFF_MARKER['+'], '<span class="line-diff-marker" aria-hidden="true">+</span>')
    .replaceAll(DIFF_MARKER['-'], '<span class="line-diff-marker" aria-hidden="true">-</span>')

  return {
    placeholder,
    language: result.language || language || '',
    value: result.value
  }
}

if (Array.isArray(input.blocks)) {
  process.stdout.write(JSON.stringify({
    blocks: input.blocks.map(renderBlock)
  }))
} else {
  process.stdout.write(JSON.stringify(renderBlock(input)))
}
