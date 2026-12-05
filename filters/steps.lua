-- Worked steps in two columns: the explanation on the left, its math on the
-- right.
--
--   ::: steps
--   First, note the following for $y^2$:
--
--   $$ ... $$
--
--   Next, ...
--
--   $$ ... $$
--   :::
--
-- Each run of text is paired with the display math that follows it, one row
-- per pair (styled as .steps in web/features.css; rows stack on narrow
-- screens). Text with no math after it gets a row of its own.

local function is_display_math(block)
  return block.t == "Para" and #block.content == 1
    and block.content[1].t == "Math" and block.content[1].mathtype == "DisplayMath"
end

function Div(el)
  if not el.classes:includes("steps") then
    return nil
  end

  local rows = {}
  local text = {}
  local function row(mathBlock)
    local cells = {
      pandoc.Div(text, pandoc.Attr("", { "step-text" })),
      pandoc.Div(mathBlock and { mathBlock } or {}, pandoc.Attr("", { "step-math" })),
    }
    rows[#rows + 1] = pandoc.Div(cells, pandoc.Attr("", { "step" }))
    text = {}
  end

  for _, block in ipairs(el.content) do
    if is_display_math(block) then
      row(block)
    else
      text[#text + 1] = block
    end
  end
  if #text > 0 then
    row(nil)
  end

  -- Other classes stay, e.g. ::: {.steps .unnumbered} (no step numbers).
  return pandoc.Div(rows, pandoc.Attr(el.identifier, el.classes, el.attributes))
end
