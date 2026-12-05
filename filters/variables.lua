-- Math variables: <!-- let x = purple --> ... <!-- unlet x -->. The syntax
-- and matching rules are in tex_vars.lua (next to this filter), which an
-- editor plugin can share for highlighting.
--
-- Runs first, so walkthrough slides (widgets.lua) and ::: steps
-- (steps.lua) get the expanded math. Elements are visited in
-- document order, so a declaration only affects the math after it.

local dir = PANDOC_SCRIPT_FILE:match("^(.*)/[^/]*$") or "."
local tex_vars = dofile(dir .. "/tex_vars.lua")

local vars = {}

local function warn(messages)
  for _, message in ipairs(messages) do
    io.stderr:write("variables.lua: " .. message .. "\n")
  end
end

local function raw(el)
  if el.format ~= "html" then
    return nil
  end
  local directives, rest, warnings = tex_vars.directives(el.text)
  warn(warnings)
  if #directives == 0 then
    return nil
  end
  warn(tex_vars.apply(vars, directives))
  if rest:match("^%s*$") then
    return {}
  end
  el.text = rest
  return el
end

return {
  {
    traverse = "topdown",
    RawBlock = raw,
    RawInline = raw,
    Math = function(el)
      if next(vars) == nil then
        return nil
      end
      local text = tex_vars.expand(el.text, vars)
      if text == el.text then
        return nil
      end
      el.text = text
      return el
    end,
  },
}
