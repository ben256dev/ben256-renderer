#!/bin/sh
# Renders examples/features.md with both defaults files and the default template, and checks the markup
# each feature should produce; then checks the browser scripts' syntax.
# Usage: sh tests/run.sh   (from anywhere; needs pandoc, node and `npm ci` in highlight/)
set -eu

repo="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
failures=0

render() { # <defaults name> <output>
	pandoc "$repo/examples/features.md" --standalone \
		--defaults="$repo/defaults/$1.yaml" \
		--template="$repo/templates/default/template.html" \
		--lua-filter="$repo/filters/links.lua" \
		--metadata site_key=test \
		--output "$2"
}

expect() { # <file> <description> <fixed string>
	if grep -qF -- "$3" "$1"; then
		echo "ok    $(basename "$1" .html): $2"
	else
		echo "FAIL  $(basename "$1" .html): $2 (no $3)"
		failures=$((failures + 1))
	fi
}

if [ ! -d "$repo/highlight/node_modules/highlight.js" ]; then
	echo "highlight.js is missing, run: (cd highlight && npm ci)" >&2
	exit 1
fi

render fast "$tmp/fast.html"
render final "$tmp/final.html"

for page in "$tmp/fast.html" "$tmp/final.html"; do
	expect "$page" "colored text" '<span class="text-red">red</span>'
	expect "$page" "exact color" '<span style="color: #f6511d">an exact'
	expect "$page" "abbreviation" '<abbr title="Normalized Device Coordinates">NDC</abbr>'
	expect "$page" "math variable" '\purple{x}'
	expect "$page" "math variable with accent" '\green{\vec{u}}'
	expect "$page" "steps" '<div class="steps">'
	expect "$page" "step" '<div class="step-math">'
	expect "$page" "widget" 'data-widget-src="/widgets/example?tip=Drag%20the%20point."'
	expect "$page" "video" 'article-video-embed'
	expect "$page" "walkthrough" '<section class="article-walkthrough"'
	expect "$page" "walkthrough slide value" '{{x:2}}'
	expect "$page" "links to rendered pages" 'href="other.html#start"'
	expect "$page" "site key" 'data-site-key="test"'
	expect "$page" "MathJax" 'mathjax@3/es5/tex-mml-chtml.js'
done

final="$tmp/final.html"
expect "$final" "highlighting" '<span class="hljs-keyword">func</span>'
expect "$final" "copy target" '<span class="copy-target" data-copy-b64="bWFrZSBpbnN0YWxs">'
expect "$final" "diff block, removed line" '<span class="line-remove"><span class="diff-line"><span class="line-diff-marker" aria-hidden="true">-</span>'
expect "$final" "diff block, added line" '<span class="line-add"><span class="diff-line"><span class="line-diff-marker" aria-hidden="true">+</span>'
expect "$final" "C3 grammar" '<code class="hljs language-c3">'
expect "$final" "HLSL as C++" '<code class="hljs language-cpp">'

for script in "$repo/web/article.js" "$repo/templates/default/theme.js" "$repo/highlight/highlight-code.mjs"; do
	if node --check "$script"; then
		echo "ok    node --check $(basename "$script")"
	else
		echo "FAIL  node --check $(basename "$script")"
		failures=$((failures + 1))
	fi
done

if [ "$failures" -gt 0 ]; then
	echo "$failures check(s) failed"
	exit 1
fi
echo "all checks passed"
