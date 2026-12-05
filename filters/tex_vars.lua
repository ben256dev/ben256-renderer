-- Math variables: declare once, write the bare name in math.
--
--   <!-- let x = purple -->      x becomes \purple{x}
--   <!-- let u = green vec -->   u becomes \green{\vec{u}} (any accent: vec, hat, bar, ...)
--   <!-- let E = \blue{E} -->    any TeX, inserted as written
--   <!-- let \theta = red -->    control-sequence names work too
--   <!-- let h_1 = red -->       subscripted names: h_1 or h_{1} in math
--   <!-- unlet x -->             later math leaves x alone
--
-- A declaration applies from where it appears until it is redefined or
-- unlet. Only math is rewritten, by TeX token: with d and x defined, `2dx`
-- becomes `2\yellow{d}\purple{x}`, and the x in \max never matches, nor a
-- bare subscript letter (the x in u_x; _{x} is the variable). With u
-- declared, \vec{u} (or \hat{u}, \bar{u}, ...) becomes the whole accented
-- symbol in u's color; \vec{u} can also be declared by itself. Left
-- alone: the arguments of the palette color macros (so \gray{-\,x^2} stays
-- gray), \textcolor, \class, \text..., \math{rm,bb,cal,...}, \operatorname,
-- \begin/\end, and {{name}} widget placeholders.
--
-- Plain Lua with no pandoc dependency: filters/variables.lua uses it to
-- rewrite the math, and an editor plugin can use scan() to color the
-- variables in the editor.

local M = {}

-- Same names as filters/text-color.lua and the MathJax macros in
-- templates/default/template.html.
M.palette = {
  red = true, orange = true, yellow = true, green = true, teal = true,
  blue = true, purple = true, pink = true, gray = true,
}

-- Macros whose brace arguments are skipped, and how many. "all" skips every
-- brace group that follows (\begin{array}{rcl}). Optional [..] arguments
-- are always skipped too.
local skip_args = {
  textcolor = 2, color = 1, class = 2, cssId = 2, style = 2,
  text = 1, textrm = 1, textbf = 1, textit = 1, textsf = 1, texttt = 1,
  mathrm = 1, mathbb = 1, mathcal = 1, mathfrak = 1, mathsf = 1,
  mathtt = 1, mathscr = 1, operatorname = 1, label = 1,
  begin = "all", ["end"] = 1,
}
for name in pairs(M.palette) do
  skip_args[name] = 1
end

-- Accents and styles whose argument is one symbol: with u declared,
-- \vec{u} becomes the whole accented symbol in u's color (\green{\vec{u}}).
local accents = {
  vec = true, hat = true, bar = true, dot = true, ddot = true, tilde = true,
  check = true, breve = true, widehat = true, widetilde = true,
  overline = true, overrightarrow = true, mathbf = true, boldsymbol = true,
  bm = true,
}

-- A name is a letter (x), a subscripted letter (h_1, written h_1 or h_{1}
-- in math), a command (\theta), or an accented one (\vec{u}).
local function valid_name(name)
  return name:match("^%a$") ~= nil or name:match("^%a_%w+$") ~= nil
    or name:match("^\\%a+$") ~= nil
    or name:match("^\\%a+{%a}$") ~= nil or name:match("^\\%a+{\\%a+}$") ~= nil
end

-- h_{1} and h_1 declare the same name.
local function normalize_name(name)
  return (name:gsub("^(%a)_{(%w+)}$", "%1_%2"))
end

-- The value a declaration stands for. Plain words are shorthand: a palette
-- color and/or an accent, in any order, so `green vec` makes the name always
-- \green{\vec{u}}, `vec` an uncolored \vec{u}, `green` just \green{u}.
-- Anything else is TeX, used as written.
local function value_for(name, value)
  local color, accent, other = nil, nil, false
  for word in value:gmatch("%S+") do
    if M.palette[word] and not color then
      color = word
    elseif accents[word] and not accent then
      accent = word
    else
      other = true
    end
  end
  if other or not (color or accent) then
    return value
  end
  local result = name
  if accent then
    result = "\\" .. accent .. "{" .. result .. "}"
  end
  if color then
    result = "\\" .. color .. "{" .. result .. "}"
  end
  return result
end

-- Parses the HTML comments in a raw HTML string. Returns the list of
-- directives ({op="let", name, value} / {op="unlet", name}), the text left
-- once they are removed, and a list of warnings for comments that start
-- with let/unlet but don't parse.
function M.directives(raw)
  local found, warnings = {}, {}
  local rest = raw:gsub("<!%-%-(.-)%-%->", function(body)
    local trimmed = body:match("^%s*(.-)%s*$")
    local keyword = trimmed:match("^(%a+)")
    if keyword ~= "let" and keyword ~= "unlet" then
      return nil
    end
    if keyword == "let" then
      local name, value = trimmed:match("^let%s+(%S+)%s*=%s*(.-)$")
      name = name and normalize_name(name)
      if name and value ~= "" and valid_name(name) then
        local expanded = value_for(name, value)
        -- Plain words that aren't all colors/accents are a typo, not TeX.
        if expanded == value and value:match("^[%a%s]+$") and #value > 1 then
          warnings[#warnings + 1] = "unknown color or accent in <!--" .. body .. "-->"
          return nil
        end
        found[#found + 1] = { op = "let", name = name, value = expanded }
        return ""
      end
    else
      local name = trimmed:match("^unlet%s+(%S+)$")
      name = name and normalize_name(name)
      if name and valid_name(name) then
        found[#found + 1] = { op = "unlet", name = name }
        return ""
      end
    end
    warnings[#warnings + 1] = "can't parse <!--" .. body .. "-->"
    return nil
  end)
  return found, rest, warnings
end

-- Applies directives to a variable table (name -> value). Returns warnings
-- for unlets of names that aren't defined.
function M.apply(vars, directives)
  local warnings = {}
  for _, d in ipairs(directives) do
    if d.op == "let" then
      vars[d.name] = d.value
    elseif vars[d.name] then
      vars[d.name] = nil
    else
      warnings[#warnings + 1] = "unlet of undefined variable " .. d.name
    end
  end
  return warnings
end

-- Index just past the brace or bracket group that opens at i (tex:sub(i, i)
-- is "{" or "["), or #tex + 1 if it never closes.
local function group_end(tex, i)
  local open = tex:sub(i, i)
  local close = open == "{" and "}" or "]"
  local depth, n = 0, #tex
  while i <= n do
    local c = tex:sub(i, i)
    if c == "\\" then
      i = i + 2
    else
      if c == open then
        depth = depth + 1
      elseif c == close then
        depth = depth - 1
        if depth == 0 then
          return i + 1
        end
      end
      i = i + 1
    end
  end
  return n + 1
end

-- Index past the arguments of a skipped macro, starting right after its name.
local function skip_macro_args(tex, i, count)
  local skipped = 0
  while true do
    local j = i
    while tex:sub(j, j):match("^%s$") do
      j = j + 1
    end
    local c = tex:sub(j, j)
    if c == "[" then
      i = group_end(tex, j)
    elseif c == "{" and (count == "all" or skipped < count) then
      i = group_end(tex, j)
      skipped = skipped + 1
    else
      return i
    end
  end
end

-- Occurrences of defined variables in a math string, in order, as
-- { start = byte, stop = byte (inclusive), name = name }.
function M.scan(tex, vars)
  local found, i, n = {}, 1, #tex
  while i <= n do
    local c = tex:sub(i, i)
    if c == "\\" then
      local word = tex:match("^\\%a+", i)
      if word then
        local stop = i + #word - 1
        -- \vec{u}: declared itself, or the accent of a declared u.
        local arg = accents[word:sub(2)] and tex:match("^%s*{%s*(\\?%a+)%s*}", stop + 1)
        local group = arg and tex:match("^%s*{[^}]*}", stop + 1)
        if arg and not arg:match("^%a%a") and (vars[word .. "{" .. arg .. "}"] or vars[arg]) then
          local full = word .. "{" .. arg .. "}"
          local hit = { start = i, stop = stop + #group, name = full }
          if not vars[full] then
            hit.name, hit.accent = arg, word
          end
          found[#found + 1] = hit
          i = hit.stop + 1
        else
          if vars[word] then
            found[#found + 1] = { start = i, stop = stop, name = word }
          end
          i = stop + 1
          local count = skip_args[word:sub(2)]
          if count then
            i = skip_macro_args(tex, i, count)
          end
        end
      else
        i = i + 2 -- \, \{ \\ and other control symbols
      end
    elseif tex:match("^{{[%w_]+}}", i) or tex:match("^{{[%w_]+:%d+}}", i) then
      -- {{name}} / {{name:0}} widget placeholders (web/article.js); a plain
      -- {{} + y^2} group is scanned normally.
      i = i + #(tex:match("^{{[%w_]+}}", i) or tex:match("^{{[%w_]+:%d+}}", i))
    elseif c:match("%a") then
      -- A bare letter right after _ is a component label (u_x), not the
      -- variable; write _{x} to mean the variable.
      local subscript = tex:sub(1, i - 1):match("_%s*$") ~= nil
      -- h_1 / h_{1} when declared, before the plain letter h.
      local sub = not subscript and (tex:match("^%a_%w", i) or tex:match("^%a_{%w+}", i))
      local subname = sub and normalize_name(sub)
      if subname and vars[subname] then
        found[#found + 1] = { start = i, stop = i + #sub - 1, name = subname }
        i = i + #sub
      elseif vars[c] and not subscript then
        found[#found + 1] = { start = i, stop = i, name = c }
        i = i + 1
      else
        i = i + 1
      end
    else
      i = i + 1
    end
  end
  return found
end

-- The math string with every occurrence replaced by its value. Values are
-- inserted as written and not rescanned.
function M.expand(tex, vars)
  local out, last = {}, 1
  for _, hit in ipairs(M.scan(tex, vars)) do
    out[#out + 1] = tex:sub(last, hit.start - 1)
    local value = vars[hit.name]
    if hit.accent then
      -- \vec{u} with u declared: a color shorthand colors the whole
      -- \vec{u}; a value that already has the accent is used as is;
      -- anything else gets the accent around it.
      local accented = hit.accent .. "{" .. hit.name .. "}"
      local color = value == nil and nil
        or (value:sub(1, 1) == "\\" and value:match("^\\(%a+){") or nil)
      if color and M.palette[color] and value == "\\" .. color .. "{" .. hit.name .. "}" then
        value = "\\" .. color .. "{" .. accented .. "}"
      elseif not value:find(accented, 1, true) then
        value = accented:gsub("{.*}$", function() return "{" .. value .. "}" end)
      end
    end
    -- A value ending in a control word would swallow a following letter
    -- (\alpha then y is \alphay), so separate them.
    if value:match("\\%a+$") and tex:sub(hit.stop + 1, hit.stop + 1):match("%a") then
      value = value .. " "
    end
    out[#out + 1] = value
    last = hit.stop + 1
  end
  out[#out + 1] = tex:sub(last)
  return table.concat(out)
end

return M
