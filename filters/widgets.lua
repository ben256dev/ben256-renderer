local function esc(s)
  s = s or ""
  s = tostring(s)
  s = s:gsub("&", "&amp;")
  s = s:gsub("<", "&lt;")
  s = s:gsub(">", "&gt;")
  s = s:gsub('"', "&quot;")
  return s
end

local function urlencode(s)
  s = tostring(s or "")
  return (s:gsub("\n", "\r\n")
    :gsub("([^%w%-_%.~ ])", function(c)
      return string.format("%%%02X", string.byte(c))
    end)
    :gsub(" ", "%%20"))
end

local function parse_embed_src(src)
  local scheme, rest = tostring(src):match("^([%a][%w+.-]*):(.*)$")
  if not scheme or not rest then
    return nil, nil
  end
  return scheme, rest
end

local function parse_widget_link(link)
  local scheme, target = parse_embed_src(link.target or "")
  if scheme ~= "widget" then
    return nil
  end

  local caption = pandoc.utils.stringify(link.content or {})
  local title = caption ~= "" and caption or "Embedded interactive widget"
  local options = {}
  local titleText = tostring(link.title or "")

  if titleText:match("(^|%s)no_tip(%s|$)") then
    options.no_tip = true
  end

  local tipValue = titleText:match('tip="(.-)"')
    or titleText:match("tip='(.-)'")
    or titleText:match("tip=([^%s]+)")
  if tipValue ~= nil then
    options.tip = tipValue
  end

  for token in titleText:gmatch("%S+") do
    if token == "square" then
      options.aspect_ratio = "1 / 1"
    elseif token ~= "no_tip" and not token:match("^tip=") then
      local key, value = token:match("^([%a_]+)=(.+)$")
      if key == "pad" and value and value ~= "" then
        options.padding = value
      elseif (key == "ratio" or key == "aspect") and value and value ~= "" then
        options.aspect_ratio = value:gsub("/", " / ")
      elseif key == "height" and value and value ~= "" then
        options.height = value
      end
    end
  end

  return {
    target = target,
    caption = caption,
    title = title,
    options = options,
  }
end

local function parse_video_link(link)
  local scheme, target = parse_embed_src(link.target or "")
  if scheme ~= "video" then
    return nil
  end

  local provider, asset = tostring(target):match("^([^/]+)/(.+)$")
  if not provider or not asset then
    return nil
  end

  local caption = pandoc.utils.stringify(link.content or {})
  local title = caption ~= "" and caption or "Embedded video"
  local options = {
    aspect_ratio = "16 / 9",
  }
  local titleText = tostring(link.title or "")

  for token in titleText:gmatch("%S+") do
    local key, value = token:match("^([%a_]+)=(.+)$")
    if (key == "ratio" or key == "aspect") and value and value ~= "" then
      options.aspect_ratio = value:gsub("/", " / ")
    elseif key == "title" and value and value ~= "" then
      title = value:gsub("_", " ")
    end
  end

  return {
    provider = provider,
    asset = asset,
    caption = caption,
    title = title,
    options = options,
  }
end

local function resolve_video_embed_src(parsed)
  if parsed.provider == "youtube" then
    return "https://www.youtube-nocookie.com/embed/" .. parsed.asset
  end

  if parsed.provider == "shthub" then
    return "https://shthub.org/embed/" .. parsed.asset
  end

  return nil
end

local function render_video_link(link)
  local parsed = parse_video_link(link)
  if not parsed then
    return nil
  end

  local embedSrc = resolve_video_embed_src(parsed)
  if not embedSrc then
    return nil
  end

  local figureStyle = parsed.options.aspect_ratio ~= nil
    and (' style="--widget-frame-aspect-ratio:' .. esc(parsed.options.aspect_ratio) .. '"')
    or ""
  local html = table.concat({
    '<figure class="widget-frame widget-frame--aspect article-video-embed" data-video-provider="', esc(parsed.provider), '"', figureStyle, '>',
    '<iframe src="', esc(embedSrc),
    '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen title="', esc(parsed.title),
    '" height="420"></iframe>',
  })

  if parsed.caption ~= "" then
    html = html .. '<figcaption>' .. esc(parsed.caption) .. '</figcaption>'
  end

  html = html .. '</figure>'
  return html
end

local function append_widget_query_params(target, extra_params)
  if not extra_params then
    return target
  end

  for key, value in pairs(extra_params) do
    if value ~= nil and value ~= "" then
      local separator = target:find("?", 1, true) and "&" or "?"
      target = target .. separator .. urlencode(key) .. "=" .. urlencode(value)
    end
  end

  return target
end

local function render_widget_figure(parsed, extra_params)
  local target = parsed.target
  local options = parsed.options

  if options.tip ~= nil or options.no_tip then
    local separator = target:find("?", 1, true) and "&" or "?"
    if options.no_tip then
      target = target .. separator .. "tip="
    else
      target = target .. separator .. "tip=" .. urlencode(options.tip)
    end
  end

  target = append_widget_query_params(target, extra_params)

  local figureClasses = "widget-frame"
  local figureStyleParts = {}
  if options.aspect_ratio then
    figureClasses = figureClasses .. " widget-frame--aspect"
    table.insert(figureStyleParts, "--widget-frame-aspect-ratio:" .. esc(options.aspect_ratio))
  end
  if options.padding then
    table.insert(figureStyleParts, "--widget-frame-padding-inline:" .. esc(options.padding))
  end
  if options.height then
    table.insert(figureStyleParts, "--widget-frame-height:" .. esc(options.height))
  end
  local figureStyle = #figureStyleParts > 0
    and (' style="' .. table.concat(figureStyleParts, ';') .. '"')
    or ""

  local html = table.concat({
    '<figure class="', figureClasses, '" data-widget-description="', esc(parsed.caption), '"', figureStyle, '>',
    '<iframe data-widget-src="', esc(target),
    '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="fullscreen" title="', esc(parsed.title),
    '" height="420"></iframe>',
  })

  if parsed.caption ~= "" then
    html = html .. '<figcaption>' .. esc(parsed.caption) .. '</figcaption>'
  end

  html = html .. '</figure>'
  return html
end

local function render_widget_link(link, extra_params)
  local parsed = parse_widget_link(link)
  if not parsed then
    return nil
  end

  return render_widget_figure(parsed, extra_params)
end

local function append_query_params_to_widget_html(html, extra_params)
  if not html or not extra_params then
    return html
  end

  local updated = html
  for key, value in pairs(extra_params) do
    if value ~= nil and value ~= "" then
      updated = updated:gsub(
        '(data%-widget%-src=")([^"]-)"',
        function(prefix, src)
          local separator = src:find("?", 1, true) and "&" or "?"
          return prefix .. src .. separator .. urlencode(key) .. "=" .. urlencode(value) .. '"'
        end,
        1
      )
    end
  end

  return updated
end

local function render_blocks_to_html(blocks)
  if #blocks == 0 then
    return ""
  end
  -- Match the outer pandoc invocation's --mathjax: without this, inline
  -- math inside a slide body serializes with literal $...$ delimiters
  -- instead of \(...\), which template.html's MathJax config doesn't
  -- recognize, so slide math would silently fail to render.
  return pandoc.write(pandoc.Pandoc(blocks), "html", { html_math_method = { method = "mathjax" } })
end

local WALKTHROUGH_PREV_ICON = [[
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M15.6 6.2c0-.95-1.08-1.5-1.85-.92l-7.38 5.55a1.47 1.47 0 0 0 0 2.34l7.38 5.55c.77.58 1.85.03 1.85-.92z" /></svg>
]]
local WALKTHROUGH_NEXT_ICON = [[
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.4 6.2c0-.95 1.08-1.5 1.85-.92l7.38 5.55a1.47 1.47 0 0 1 0 2.34l-7.38 5.55c-.77.58-1.85.03-1.85-.92z" /></svg>
]]

local function extract_slide_key(slide_div)
  if #slide_div.content == 0 then
    return nil, nil, nil
  end

  local first = slide_div.content[1]
  if first.t ~= "Para" then
    return nil, nil, nil
  end

  local key = pandoc.utils.stringify(first)
  local section, index = key:match("^([^:%s]+):(%d+)$")
  if not section or not index then
    return nil, nil, nil
  end

  local bodyBlocks = {}
  for i = 2, #slide_div.content do
    bodyBlocks[#bodyBlocks + 1] = slide_div.content[i]
  end

  return key, section, tonumber(index), bodyBlocks
end

function Para(el)
  if #el.content ~= 1 then
    return nil
  end

  local link = el.content[1]
  if link.t ~= "Link" then
    return nil
  end

  local html = render_widget_link(link)
  if not html then
    html = render_video_link(link)
  end
  if not html then
    return nil
  end

  return pandoc.RawBlock("html", html)
end

-- A slide's `::: right` div holds what goes in the column beside its text,
-- e.g. equations. It can use {{name}} placeholders, which web/article.js
-- fills with the live values the widget posts ({{x:0}} for 0 decimals; 2 by
-- default). Returns the slide's own HTML and the right column's (or nil).
local function render_slide(blocks)
  local body = {}
  local right = {}
  for _, block in ipairs(blocks) do
    if block.t == "Div" and block.classes:includes("right") then
      for _, inner in ipairs(block.content) do
        right[#right + 1] = inner
      end
    else
      body[#body + 1] = block
    end
  end
  return render_blocks_to_html(body), (#right > 0 and render_blocks_to_html(right) or nil)
end

-- Two ways to write a walkthrough's slides:
--
--   ::: {.walkthrough section=circles}
--   [Caption](widget:/widgets/name "square")
--
--   First slide.
--
--   ---
--
--   Second slide.
--   :::
--
-- Everything after the widget link is a slide, split at each `---` (which
-- needs a blank line above it, or Markdown reads it as a heading underline).
-- `section` is optional: it tells a widget used in several walkthroughs
-- which one this is, and widgets fall back to their own default without it.
-- The older form, a `::: slide` div per slide starting with a `SECTION:N`
-- key line, still works.
function Div(el)
  if not el.classes:includes("walkthrough") then
    return nil
  end

  local widgetLink = nil
  local slides = {}
  local looseBlocks = {}

  for _, block in ipairs(el.content) do
    if widgetLink == nil and block.t == "Para" and #block.content == 1 and block.content[1].t == "Link"
      and parse_widget_link(block.content[1]) then
      widgetLink = block.content[1]
    elseif widgetLink == nil and block.t == "RawBlock" and block.format == "html" and block.text:match('<figure class="widget%-frame') then
      widgetLink = block.text
    elseif block.t == "Div" and block.classes:includes("slide") then
      local key, section, index, bodyBlocks = extract_slide_key(block)
      if key and section and index then
        local bodyHtml, rightHtml = render_slide(bodyBlocks)
        slides[#slides + 1] = {
          key = key,
          section = section,
          index = index,
          body_html = bodyHtml,
          right_html = rightHtml,
        }
      end
    else
      looseBlocks[#looseBlocks + 1] = block
    end
  end

  if #slides == 0 then
    local section = el.attributes.section
    if section == "" then
      section = nil
    end
    local current = {}
    local function flush()
      if #current > 0 then
        local index = #slides + 1
        local bodyHtml, rightHtml = render_slide(current)
        slides[index] = {
          key = section and (section .. ":" .. index) or tostring(index),
          section = section,
          index = index,
          body_html = bodyHtml,
          right_html = rightHtml,
        }
      end
      current = {}
    end
    for _, block in ipairs(looseBlocks) do
      if block.t == "HorizontalRule" then
        flush()
      else
        current[#current + 1] = block
      end
    end
    flush()
  end

  if not widgetLink or #slides == 0 then
    return nil
  end

  table.sort(slides, function(a, b)
    if a.section == b.section then
      return a.index < b.index
    end
    return a.section < b.section
  end)

  local firstSlide = slides[1]
  local widgetHtml = type(widgetLink) == "string"
    and append_query_params_to_widget_html(widgetLink, { walkthrough_section = firstSlide.section })
    or render_widget_link(widgetLink, { walkthrough_section = firstSlide.section })

  local slideTemplateHtml = {}
  for _, slide in ipairs(slides) do
    slideTemplateHtml[#slideTemplateHtml + 1] = table.concat({
      '<template data-walkthrough-slide data-slide-key="', esc(slide.key), '"',
      slide.section and (' data-slide-section="' .. esc(slide.section) .. '"') or '',
      ' data-slide-index="', tostring(slide.index), '">',
      slide.body_html,
      slide.right_html and ('<template data-slide-right>' .. slide.right_html .. '</template>') or '',
      '</template>',
    })
  end

  local html = table.concat({
    '<section class="article-walkthrough" data-walkthrough-section="', esc(firstSlide.section),
    '" data-walkthrough-total-slides="', tostring(#slides), '">',
    '<div class="article-walkthrough-widget">',
    widgetHtml,
    '</div>',
    '<div class="article-walkthrough-controls" aria-label="Walkthrough navigation">',
    '<button class="feature-button article-walkthrough-button is-disabled" type="button" data-action="prev" aria-label="Previous slide" aria-disabled="true">', WALKTHROUGH_PREV_ICON, '</button>',
    '<button class="feature-button article-walkthrough-button', (#slides > 1 and '' or ' is-disabled'), '" type="button" data-action="next" aria-label="Next slide" aria-disabled="', (#slides > 1 and 'false' or 'true'), '">', WALKTHROUGH_NEXT_ICON, '</button>',
    '</div>',
    '<div class="article-walkthrough-copy">',
    '<div class="article-walkthrough-status" data-walkthrough-status>',
    tostring(firstSlide.index), '/', tostring(#slides),
    '</div>',
    '<div class="article-walkthrough-copy-body" aria-live="polite">',
    firstSlide.body_html,
    '</div>',
    '</div>',
    table.concat(slideTemplateHtml),
    '</section>',
  })

  return pandoc.RawBlock("html", html)
end
