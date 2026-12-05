local function escape_attribute(value)
  return tostring(value)
    :gsub("&", "&amp;")
    :gsub("<", "&lt;")
    :gsub(">", "&gt;")
    :gsub('"', "&quot;")
end

function Span(el)
  local title = el.attributes.abbr
  if title == nil then
    return nil
  end

  if title == "" then
    error("abbreviation spans require a non-empty abbr attribute")
  end

  local output = { pandoc.RawInline("html", '<abbr title="' .. escape_attribute(title) .. '">') }
  for _, inline in ipairs(el.content) do
    table.insert(output, inline)
  end
  table.insert(output, pandoc.RawInline("html", "</abbr>"))
  return output
end
