-- Colored text for articles and comments.
--
--   [text]{.red}                     theme-aware palette color
--   [text]{color=#f6511d}            exact color (also #rgb)
--   [text]{color="rgb(246,81,29)"}   exact color, same as \textcolor[RGB] in math
--
-- Palette names become `text-<name>` classes styled in web/features.css;
-- exact colors become an inline `color` style with a normalized hex value.
--
-- In math, the same palette is \blue{x}, \orange{x}, ... (MathJax macros in
-- templates/default/template.html that add the same text-<name> class).

local palette = {
  red = true, orange = true, yellow = true, green = true, teal = true,
  blue = true, purple = true, pink = true, gray = true,
}

local function exact_color(value)
  value = value:gsub("%s", ""):lower()
  if value:match("^#%x%x%x$") or value:match("^#%x%x%x%x%x%x$") then
    return value
  end
  local r, g, b = value:match("^rgb%((%d+),(%d+),(%d+)%)$")
  r, g, b = tonumber(r), tonumber(g), tonumber(b)
  if r and g and b and r <= 255 and g <= 255 and b <= 255 then
    return string.format("#%02x%02x%02x", r, g, b)
  end
  return nil
end

function Span(span)
  local changed = false
  local classes = pandoc.List()
  for _, class in ipairs(span.classes) do
    if palette[class] then
      classes:insert("text-" .. class)
      changed = true
    else
      classes:insert(class)
    end
  end

  local color = span.attributes.color
  if color then
    span.attributes.color = nil
    changed = true
    local name = color:lower()
    if palette[name] then
      classes:insert("text-" .. name)
    else
      local hex = exact_color(color)
      if hex then
        span.attributes.style = "color: " .. hex
      else
        io.stderr:write("text-color.lua: ignoring unsupported color " .. color .. "\n")
      end
    end
  end

  if changed then
    span.classes = classes
    return span
  end
end
