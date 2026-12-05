-- Highlights code blocks at build time with highlight.js (highlight/highlight-code.mjs).
local function escape_attr(s)
  return (s:gsub("&", "&amp;")
           :gsub('"', "&quot;")
           :gsub("<", "&lt;")
           :gsub(">", "&gt;"))
end

local function class_attr(language)
  local attr = "hljs"
  if language and language ~= "" then
    attr = attr .. " language-" .. escape_attr(language)
  end
  return attr
end

-- The highlighter (with its language aliases) is highlight/highlight-code.mjs in this repository
local script_dir = PANDOC_SCRIPT_FILE:match("^(.*)/[^/]*$") or "."
local highlight_script = script_dir .. "/../highlight/highlight-code.mjs"

function Pandoc(doc)
  local codeblocks = {}
  local placeholder_index = 0

  local collected = doc:walk({
    CodeBlock = function(cb)
      placeholder_index = placeholder_index + 1
      table.insert(codeblocks, {
        placeholder = "__CODEBLOCK_PLACEHOLDER_" .. placeholder_index .. "__",
        language = cb.classes[1] or "",
        extra    = cb.classes[2] or "",
        code = cb.text
      })

      return pandoc.RawBlock("html", codeblocks[#codeblocks].placeholder)
    end
  })

  if #codeblocks == 0 then
    return doc
  end

  local ok, out = pcall(
    pandoc.pipe,
    "node",
    { highlight_script },
    pandoc.json.encode({ blocks = codeblocks })
  )

  if not ok then
    io.stderr:write(out .. "\n")
    return doc
  end

  local decoded = pandoc.json.decode(out)
  local rendered = {}

  local extra_by_placeholder = {}
  for _, cb in ipairs(codeblocks) do
    extra_by_placeholder[cb.placeholder] = cb.extra
  end

  for _, block in ipairs(decoded.blocks or {}) do
    local cls = class_attr(block.language or "")
    local extra = extra_by_placeholder[block.placeholder] or ""
    if extra ~= "" then
      cls = cls .. " " .. extra
    end
    rendered[block.placeholder] =
      '<pre><code class="' .. cls .. '">' ..
      block.value ..
      '</code></pre>'
  end

  return collected:walk({
    RawBlock = function(rb)
      local html = rendered[rb.text]
      if not html then
        return nil
      end
      return pandoc.RawBlock("html", html)
    end
  })
end
