---
title: Every feature
description: One page using every feature of the renderer; also the input of tests/run.sh.
date: 2026-12-04
---

## Code blocks {#code-blocks}

A plain block, highlighted at build time:

```go
func main() {
	fmt.Println("hello")
}
```

A copy target: the copy button copies only `make install`.

```bash
cd renderer && %%make install%% && cd ..
```

A diff block: one hunk, with a line of context above it.

```c3
fn void main()
{
-	io::printn("hello");
+	io::printn("hello, world");
}
```

HLSL is highlighted with highlight.js's C++ grammar:

```hlsl
float4 main(float4 color : COLOR0) : SV_Target0
{
	return color;
}
```

## Prose

Colored text: [red]{.red}, [teal]{.teal}, [an exact color]{color=#f6511d}.
An abbreviation: [NDC]{abbr="Normalized Device Coordinates"}.

<!-- let x = purple -->
<!-- let u = green vec -->

Math variables: in $x + u$, the $x$ is purple and $u$ is a green vector, until

<!-- unlet x -->

here, where $x$ is plain again.

::: steps
Start from the definition.

$$
a^2 + b^2 = c^2
$$

Subtract \(b^2\) from both sides.

$$
a^2 = c^2 \gray{-\, b^2}
$$
:::

## Widgets

[A widget, square](widget:/widgets/example "square tip=\"Drag the point.\"")

[A video](video:youtube/dQw4w9WgXcQ "ratio=16/9")

::: walkthrough
[A widget with slides](widget:/widgets/example "ratio=4/3")

The first slide.

---

The second slide, with a value from the widget beside it.

::: right
$x = {{x:2}}$
:::
:::

## Links

[Another page](other.md) and [a section of it](other.md#start) point at the rendered HTML with `links.lua`.
