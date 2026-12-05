-- Inlines a blurred, low-resolution placeholder (LQIP) for each image, linked to the full image.
-- Needs ffmpeg. LTHUMB_WIDTH sets the placeholder width (default 900), and LQIP_CACHE_DIR
-- where placeholders are cached between builds (default .lqip-cache, relative to the working directory).
local thumb_width = os.getenv("LTHUMB_WIDTH") or "900"
local cache_dir = os.getenv("LQIP_CACHE_DIR") or ".lqip-cache"

local function esc(s)
  s = s or ""
  s = s:gsub("&", "&amp;")
  s = s:gsub("<", "&lt;")
  s = s:gsub(">", "&gt;")
  s = s:gsub('"', "&quot;")
  return s
end

local function mime_for(path)
  local lower = path:lower()
  if lower:match("%.png([%?%#].*)?$") then return "image/png" end
  if lower:match("%.jpe?g([%?%#].*)?$") then return "image/jpeg" end
  if lower:match("%.webp([%?%#].*)?$") then return "image/webp" end
  if lower:match("%.gif([%?%#].*)?$") then return "image/gif" end
  if lower:match("%.svg([%?%#].*)?$") then return "image/svg+xml" end
  return "image/png"
end

local function is_remote(path)
  return path:match("^https?://") ~= nil
end

local function is_custom_embed(path)
  return type(path) == "string" and path:match("^[%a][%w+.-]*:") ~= nil and not path:match("^https?://") and not path:match("^data:")
end

local function shell_quote(s)
  return "'" .. tostring(s):gsub("'", "'\\''") .. "'"
end

local function file_exists(path)
  local f = io.open(path, "r")
  if not f then
    return false
  end
  f:close()
  return true
end

local function read_file(path)
  local f = io.open(path, "r")
  if not f then
    return nil
  end
  local content = f:read("*a")
  f:close()
  return content
end

local function write_file(path, content)
  local f = io.open(path, "w")
  if not f then
    return false
  end
  f:write(content)
  f:close()
  return true
end

local function sha1(value)
  local p = io.popen("printf %s " .. shell_quote(value) .. " | sha1sum", "r")
  if not p then
    return nil
  end
  local out = p:read("*l")
  p:close()
  if not out then
    return nil
  end
  return out:match("^([0-9a-fA-F]+)")
end

local function local_mtime(path)
  if is_remote(path) then
    return ""
  end

  local p = io.popen("stat -c %Y " .. shell_quote(path), "r")
  if not p then
    return ""
  end
  local out = p:read("*l") or ""
  p:close()
  return out
end

local function cache_path_for(path)
  local key = table.concat({ thumb_width, path, local_mtime(path) }, "|")
  local digest = sha1(key)
  if not digest then
    return nil
  end
  return cache_dir .. "/" .. digest .. ".txt"
end

local function local_copy_for(path)
  if not is_remote(path) then
    return path, nil
  end

  local mktemp = io.popen("mktemp", "r")
  if not mktemp then
    return nil, nil
  end

  local tmp = mktemp:read("*l")
  local ok = mktemp:close()
  if not ok or not tmp or tmp == "" then
    return nil, nil
  end

  local cmd =
    "curl -fsSL " .. shell_quote(path) ..
    " -o " .. shell_quote(tmp)

  local status = os.execute(cmd)
  if status ~= true and status ~= 0 then
    os.remove(tmp)
    return nil, nil
  end

  return tmp, true
end

local function tiny_data_uri(path)
  local local_path, cleanup = local_copy_for(path)
  if not local_path then
    return nil
  end

  local cmd =
    "ffmpeg -v error -i " .. shell_quote(local_path) ..
    " -frames:v 1 -vf scale=" .. thumb_width .. ":-1 -f image2pipe -vcodec png - | base64 -w 0"

  local p = io.popen(cmd, "r")
  if not p then
    if cleanup then
      os.remove(local_path)
    end
    return nil
  end

  local out = p:read("*a")
  local ok = p:close()
  if cleanup then
    os.remove(local_path)
  end
  if not ok or not out or out == "" then
    return nil
  end

  return "data:" .. mime_for(path) .. ";base64," .. out
end

function Image(el)
  local src = el.src or ""
  if src == "" or src:match("^data:") then
    return el
  end

  if is_custom_embed(src) then
    return el
  end

  os.execute("mkdir -p " .. shell_quote(cache_dir))
  local cache_path = cache_path_for(src)
  if cache_path and file_exists(cache_path) then
    local cached = read_file(cache_path)
    if cached and cached ~= "" then
      local alt = pandoc.utils.stringify(el.caption or {})
      local title = el.title or ""

      if title == "fig:" then
        title = ""
      end

      local title_attr = ""
      if title ~= "" then
        title_attr = ' title="' .. esc(title) .. '"'
      end

      local html =
        '<a href="' .. esc(src) .. '">' ..
        '<img src="' .. cached .. '" data-full-src="' .. esc(src) ..
        '" alt="' .. esc(alt) .. '"' .. title_attr .. ' loading="lazy">' ..
        '</a>'

      return pandoc.RawInline("html", html)
    end
  end

  local tiny = tiny_data_uri(src)
  if not tiny then
    return el
  end

  if cache_path then
    write_file(cache_path, tiny)
  end

  local alt = pandoc.utils.stringify(el.caption or {})
  local title = el.title or ""

  if title == "fig:" then
    title = ""
  end

  local title_attr = ""
  if title ~= "" then
    title_attr = ' title="' .. esc(title) .. '"'
  end

  local html =
    '<a href="' .. esc(src) .. '">' ..
    '<img src="' .. tiny .. '" data-full-src="' .. esc(src) ..
    '" alt="' .. esc(alt) .. '"' .. title_attr .. ' loading="lazy">' ..
    '</a>'

  return pandoc.RawInline("html", html)
end
