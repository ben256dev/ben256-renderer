(() => {
  // The default template's light/dark theme toggle, back links and live-reload progress bar.
  // The theme is stored under "<site key>_theme", the site key being <html data-site-key> (site_key in
  // the page metadata), so sites on one origin don't share it. Changes are announced as a "theme-change"
  // event on window, and posted to every iframe (widgets) as a { type: "theme-change", ... } message.
  const SITE_KEY = document.documentElement.dataset.siteKey || 'site';
  const STORAGE_KEY = SITE_KEY + '_theme';
  const LIGHT_THEME_COLOR = '#f6f3ec';
  const DARK_THEME_COLOR = '#070707';
  const root = document.documentElement;
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  const media = window.matchMedia?.('(prefers-color-scheme: light)');

  const getStoredTheme = () => {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  };

  const systemTheme = () => (media?.matches ? 'light' : 'dark');
  const resolveTheme = () => getStoredTheme() || systemTheme();

  const updateThemeColor = (theme) => {
    if (!themeColorMeta) return;
    themeColorMeta.content = theme === 'light' ? LIGHT_THEME_COLOR : DARK_THEME_COLOR;
  };

  const collectThemeProperties = () => {
    const styles = getComputedStyle(root);
    const properties = {};
    for (const name of styles) {
      if (!name.startsWith('--')) continue;
      const value = styles.getPropertyValue(name).trim();
      if (value) properties[name] = value;
    }
    return properties;
  };

  const broadcastTheme = (theme) => {
    const detail = { theme, properties: collectThemeProperties() };
    window.dispatchEvent(new CustomEvent('theme-change', { detail }));
    document.querySelectorAll('iframe').forEach((frame) => {
      frame.contentWindow?.postMessage({
        type: 'theme-change',
        ...detail,
      }, window.location.origin);
    });
  };

  const applyTheme = (theme) => {
    root.dataset.theme = theme;
    updateThemeColor(theme);
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
      const isLight = theme === 'light';
      button.setAttribute('aria-label', isLight ? 'Switch to dark theme' : 'Switch to light theme');
      button.setAttribute('aria-pressed', String(isLight));
      button.innerHTML = isLight ? SUN_ICON : MOON_ICON;
    });
    broadcastTheme(theme);
  };

  const setStoredTheme = (theme) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures; the immediate page theme should still update.
    }
  };

  const SUN_ICON = `
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M8 1a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 8 1ZM10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM12.95 4.11a.75.75 0 1 0-1.06-1.06l-1.062 1.06a.75.75 0 0 0 1.061 1.062l1.06-1.061ZM15 8a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 15 8ZM11.89 12.95a.75.75 0 0 0 1.06-1.06l-1.06-1.062a.75.75 0 0 0-1.062 1.061l1.061 1.06ZM8 12a.75.75 0 0 1 .75.75v1.5a.75.75 0 0 1-1.5 0v-1.5A.75.75 0 0 1 8 12ZM5.172 11.89a.75.75 0 0 0-1.061-1.062L3.05 11.89a.75.75 0 1 0 1.06 1.06l1.06-1.06ZM4 8a.75.75 0 0 1-.75.75h-1.5a.75.75 0 0 1 0-1.5h1.5A.75.75 0 0 1 4 8ZM4.11 5.172A.75.75 0 0 0 5.173 4.11L4.11 3.05a.75.75 0 1 0-1.06 1.06l1.06 1.06Z"/>
    </svg>
  `;
  const MOON_ICON = `
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M14.438 10.148c.19-.425-.321-.787-.748-.601A5.5 5.5 0 0 1 6.453 2.31c.186-.427-.176-.938-.6-.748a6.501 6.501 0 1 0 8.585 8.586Z"/>
    </svg>
  `;
  const renderToggle = () => {
    const shell = document.querySelector('[data-theme-shell]');
    if (!shell) return;
    const button = document.createElement('button');
    button.className = 'site-theme-toggle';
    button.type = 'button';
    button.dataset.themeToggle = '';
    button.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'light' ? 'dark' : 'light';
      setStoredTheme(nextTheme);
      applyTheme(nextTheme);
    });
    shell.replaceChildren(button);
    applyTheme(resolveTheme());
  };

  const bindBackLinks = () => {
    document.querySelectorAll('[data-nav-back]').forEach((link) => {
      link.addEventListener('click', (event) => {
        if (window.history.length <= 1) return;
        event.preventDefault();
        window.history.back();
      });
    });
  };

  // dgett live reload (local watched deploys only; dgett's injected script
  // fires these): while a rebuild runs, a solid yellow bar across the top
  // fills over the time the last rebuild took (dgett sends it as the
  // estimate), easing toward the end if this one runs long, and completes
  // when the new version lands (web/article.js swaps it in place). A build
  // error removes it and leaves dgett's own error banner. Registered before
  // the setup below so a failure there can't stop it.
  if (window.top === window) {
    const DEFAULT_ESTIMATE_MS = 5000;
    let buildBar = null;
    let buildFrame = 0;
    const removeBuildBar = () => {
      cancelAnimationFrame(buildFrame);
      buildBar?.remove();
      buildBar = null;
    };
    window.addEventListener('dgett:building', (event) => {
      event.preventDefault();
      let info = {};
      try {
        info = JSON.parse(event.detail || '{}');
      } catch {
        // Older dgett: no estimate.
      }
      const started = Number(info.started) || Date.now();
      const estimate = Number(info.estimate) || DEFAULT_ESTIMATE_MS;
      removeBuildBar();
      buildBar = document.createElement('div');
      buildBar.setAttribute('role', 'progressbar');
      buildBar.setAttribute('aria-label', 'Rebuilding');
      buildBar.style.cssText = [
        'position:fixed', 'left:0', 'top:0', 'height:3px', 'width:0',
        'z-index:2147483647', 'pointer-events:none',
        'background:var(--text-yellow,#ffb400)',
        'transition:width 120ms linear, opacity 300ms ease',
      ].join(';');
      document.body.appendChild(buildBar);
      const tick = () => {
        const elapsed = Math.max(0, Date.now() - started);
        // 90% at the estimate, then creeping toward 99%.
        const progress = elapsed <= estimate
          ? 0.9 * (elapsed / estimate)
          : 0.9 + 0.09 * (1 - Math.exp(-(elapsed - estimate) / estimate));
        if (buildBar) buildBar.style.width = (progress * 100).toFixed(2) + '%';
        buildFrame = requestAnimationFrame(tick);
      };
      tick();
    });
    window.addEventListener('dgett:reload', () => {
      if (!buildBar) return;
      cancelAnimationFrame(buildFrame);
      const bar = buildBar;
      buildBar = null;
      bar.style.width = '100%';
      setTimeout(() => {
        bar.style.opacity = '0';
      }, 250);
      setTimeout(() => bar.remove(), 600);
    });
    window.addEventListener('dgett:builderror', removeBuildBar);
    window.addEventListener('dgett:ok', removeBuildBar);
  }

  applyTheme(resolveTheme());
  renderToggle();
  bindBackLinks();

  media?.addEventListener?.('change', () => {
    if (!getStoredTheme()) applyTheme(systemTheme());
  });
})();
