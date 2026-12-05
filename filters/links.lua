-- Point links between Markdown pages at the rendered HTML pages instead.
function Link(el)
	if not el.target:match("^%a+://") then
		el.target = el.target:gsub("README%.md", "index.html"):gsub("%.md(#?)", ".html%1")
	end
	return el
end
