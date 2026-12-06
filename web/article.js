document.addEventListener('DOMContentLoaded', () => {
  const decodeCopyValue = (value) => {
    const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  };
  const COPY_RESET_DELAY_MS = 1000;
  let articleEl = document.querySelector('article');
  const lightbox = document.querySelector('.lightbox');
  const lightboxImage = document.querySelector('.lightbox-image');
  const widgetPageOverlay = document.querySelector('.widget-page-overlay');
  const widgetPageOverlayFrame = document.querySelector('.widget-page-overlay-frame');
  const scrollProgress = document.querySelector('.scroll-progress');
  const scrollProgressBar = document.querySelector('.scroll-progress-bar');
  const pageSidebar = document.querySelector('.page-sidebar');
  const sidebarToggle = document.querySelector('.sidebar-toggle');
  const widgetProgressByWindow = new WeakMap();
  const widgetProgressStateByWindow = new WeakMap();
  const widgetFrameByWindow = new WeakMap();
  let expandedWidgetSourceFigure = null;
  const WIDGET_SHOW_ICON = `
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
      <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
    </svg>
  `;
  const applyIdleEdgeState = (progress, value) => {
    if (!progress) return;
    const nextState = value <= 0.08
      ? 'top'
      : value >= 0.92
        ? 'bottom'
        : 'middle';
    const currentState = progress.dataset.idleEdgeState || 'middle';
    if (currentState === nextState) return;
    progress.dataset.idleEdgeState = nextState;
    progress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
    if (nextState === 'top') {
      progress.classList.add('is-idle-wiped-top');
    } else if (nextState === 'bottom') {
      progress.classList.add('is-idle-wiped-bottom');
    }
  };
  const syncEmbeddedWidgetProgressPosition = (frame, progress) => {
    if (!frame || !progress) return;
    progress.style.top = (frame.offsetTop + (frame.offsetHeight / 2)) + 'px';
  };
  let scrollProgressValue = 0;
  let hasScrollProgressActivity = false;
  let progressIdleTimer = null;

  const clearProgressIdleTimer = () => {
    if (progressIdleTimer !== null) {
      window.clearTimeout(progressIdleTimer);
      progressIdleTimer = null;
    }
  };

  const clearWidgetProgressIdleTimer = (state) => {
    if (!state || state.idleTimer === null) return;
    window.clearTimeout(state.idleTimer);
    state.idleTimer = null;
  };

  const scheduleWidgetProgressFade = (progress, state) => {
    if (!progress || !state) return;
    clearWidgetProgressIdleTimer(state);
    state.idleTimer = window.setTimeout(() => {
      applyIdleEdgeState(progress, state.value);
    }, 40);
  };

  const scheduleProgressFade = () => {
    clearProgressIdleTimer();
    progressIdleTimer = window.setTimeout(() => {
      if (!scrollProgress) return;
      applyIdleEdgeState(scrollProgress, scrollProgressValue);
    }, 40);
  };

  const syncScrollProgress = () => {
    if (!scrollProgressBar || !scrollProgress || !articleEl) return;
    if (document.body.classList.contains('lightbox-active')) {
      scrollProgress.classList.add('is-hidden');
      scrollProgress.hidden = true;
      scrollProgress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
      scrollProgressBar.style.height = '0';
      clearProgressIdleTimer();
      return;
    }
    const rect = articleEl.getBoundingClientRect();
    const railHeight = scrollProgress.offsetHeight;
    const viewportHeight = window.innerHeight;
    const articleTop = window.scrollY + rect.top;
    const articleScrollable = articleEl.offsetHeight - viewportHeight;
    const articleVisible = rect.bottom > 0 && rect.top < viewportHeight;
    const isScrollable = articleScrollable > 0 && articleVisible;

    scrollProgress.classList.toggle('is-hidden', !isScrollable);
    scrollProgress.hidden = !isScrollable;
    if (!isScrollable) {
      clearProgressIdleTimer();
      scrollProgress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
      scrollProgressBar.style.height = '0';
      return;
    }

    const idealTop = (viewportHeight - railHeight) / 2;
    const minTop = Math.max(16, rect.top);
    const maxTop = Math.max(minTop, rect.bottom - railHeight);
    const top = Math.min(Math.max(idealTop, minTop), maxTop);
    scrollProgress.style.top = top + 'px';

    scrollProgressValue = Math.min(Math.max((window.scrollY - articleTop) / articleScrollable, 0), 1);
    scrollProgressBar.style.height = (scrollProgressValue * 100) + '%';
    if (!hasScrollProgressActivity) {
      applyIdleEdgeState(scrollProgress, scrollProgressValue);
    }
    scrollProgress.classList.add('is-ready');
  };

  const handleScrollProgressActivity = () => {
    if (!scrollProgress || scrollProgress.classList.contains('is-hidden')) return;
    hasScrollProgressActivity = true;
    scrollProgress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
    scheduleProgressFade();
  };

  const syncSidebarToggleState = () => {
    if (!sidebarToggle) return;
    const isCollapsed = document.body.classList.contains('nav-collapsed');
    sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
    sidebarToggle.setAttribute('aria-label', isCollapsed ? 'Show navigation' : 'Hide navigation');
  };

  // In the mobile layout the nav is one row between two arrow buttons,
  // which page through it (it can't be scrolled any other way). It starts
  // scrolled so the current article is in view (centered when it can be).
  const navBar = pageSidebar?.querySelector('.sidebar-nav-bar > .sidebar-nav-list');
  const navScrollButtons = pageSidebar ? [...pageSidebar.querySelectorAll('[data-nav-scroll]')] : [];
  const syncNavScrollButtons = () => {
    if (!navBar) return;
    const maxScroll = navBar.scrollWidth - navBar.clientWidth;
    for (const button of navScrollButtons) {
      const direction = Number(button.dataset.navScroll);
      button.disabled = direction < 0 ? navBar.scrollLeft <= 1 : navBar.scrollLeft >= maxScroll - 1;
    }
  };
  if (navBar) {
    const active = navBar.querySelector('.sidebar-nav-link.is-active');
    if (active && navBar.scrollWidth > navBar.clientWidth) {
      const barRect = navBar.getBoundingClientRect();
      const linkRect = active.getBoundingClientRect();
      navBar.scrollLeft += (linkRect.left + linkRect.width / 2) - (barRect.left + barRect.width / 2);
    }
    for (const button of navScrollButtons) {
      button.addEventListener('click', () => {
        navBar.scrollBy({ left: Number(button.dataset.navScroll) * navBar.clientWidth * 0.75, behavior: 'smooth' });
      });
    }
    navBar.addEventListener('scroll', syncNavScrollButtons, { passive: true });
    window.addEventListener('resize', syncNavScrollButtons);
    syncNavScrollButtons();
  }

  if (sidebarToggle && pageSidebar) {
    sidebarToggle.addEventListener('click', () => {
      document.body.classList.toggle('nav-collapsed');
      syncSidebarToggleState();
    });
    syncSidebarToggleState();
  }

  const closeLightbox = () => {
    lightbox.classList.remove('lightbox-open');
    lightbox.setAttribute('aria-hidden', 'true');
    lightboxImage.removeAttribute('src');
    lightboxImage.alt = '';
    document.documentElement.classList.remove('lightbox-active');
    document.body.classList.remove('lightbox-active');
  };

  const openLightbox = (src, alt) => {
    lightboxImage.src = src;
    lightboxImage.alt = alt || '';
    lightbox.classList.add('lightbox-open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('lightbox-active');
    document.body.classList.add('lightbox-active');
  };

  const closeWidgetPageOverlay = (nextSrc = null) => {
    if (!widgetPageOverlay || !widgetPageOverlayFrame) return;
    syncFigureWidgetView(expandedWidgetSourceFigure, nextSrc || widgetPageOverlayFrame.src);
    widgetPageOverlay.classList.remove('widget-page-overlay-open');
    widgetPageOverlay.setAttribute('aria-hidden', 'true');
    widgetPageOverlayFrame.removeAttribute('src');
    expandedWidgetSourceFigure = null;
    document.documentElement.classList.remove('widget-page-overlay-active');
    document.body.classList.remove('widget-page-overlay-active');
  };

  const openWidgetPageOverlay = (src, sourceFigure = null) => {
    if (!widgetPageOverlay || !widgetPageOverlayFrame) return;
    const overlayUrl = new URL(src, window.location.href);
    expandedWidgetSourceFigure = sourceFigure;
    widgetPageOverlayFrame.src = overlayUrl.toString();
    widgetPageOverlay.classList.add('widget-page-overlay-open');
    widgetPageOverlay.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('widget-page-overlay-active');
    document.body.classList.add('widget-page-overlay-active');
  };

  const syncFigureWidgetView = (figure, src) => {
    if (!figure || !src) return;
    const frame = figure.querySelector('iframe[data-widget-src]');
    if (!frame) return;
    const nextUrl = new URL(src, window.location.href);
    const currentUrl = new URL(frame.src || frame.dataset.widgetSrc, window.location.href);
    const shouldRestoreMenu = nextUrl.searchParams.get('menu') === '1';
    const restoreMenuState = () => {
      frame.focus({ preventScroll: true });
      frame.contentWindow?.postMessage({
        type: 'widget-shell-set-menu-state',
        open: true,
        focusAction: 'fullscreen',
      }, window.location.origin);
    };
    if (nextUrl.searchParams.get('menu') === '1') {
      currentUrl.searchParams.set('menu', '1');
    } else {
      currentUrl.searchParams.delete('menu');
    }
    if (nextUrl.searchParams.get('view') === 'source') {
      currentUrl.searchParams.set('view', 'source');
    } else {
      currentUrl.searchParams.delete('view');
    }
    const nextHref = currentUrl.toString();
    if (frame.src !== nextHref) {
      figure.classList.remove('is-loaded');
      if (shouldRestoreMenu) {
        frame.addEventListener('load', () => {
          restoreMenuState();
        }, { once: true });
      }
      frame.src = nextHref;
      if (!shouldRestoreMenu) {
        frame.focus({ preventScroll: true });
      }
    } else if (shouldRestoreMenu) {
      restoreMenuState();
    }
  };

  const setWidgetHidden = (figure, hidden) => {
    if (!figure) return;
    figure.classList.toggle('is-hidden', hidden);
  };

  // title is a string, or a function giving the current title (a code
  // block's copy mode can change), read again whenever it is restored.
  const copyFeedbackTimers = new WeakMap();
  const attachFeatureCopyButton = (button, getCopyText, title = 'Copy code block', {
    selectable = false,
    feedbackButton = button,
  } = {}) => {
    const currentTitle = () => (typeof title === 'function' ? title() : title);
    const suppressPressDefaults = (event) => {
      event.preventDefault();
      event.stopPropagation();
    };

    button.setAttribute('aria-label', currentTitle());
    button.title = currentTitle();

    if (!selectable) {
      button.addEventListener('mousedown', suppressPressDefaults);
      button.addEventListener('pointerdown', suppressPressDefaults);
      button.addEventListener('touchstart', suppressPressDefaults, { passive: false });
      button.addEventListener('contextmenu', suppressPressDefaults);
    } else {
      button.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        button.click();
      });
    }

    button.addEventListener('click', async (event) => {
      if (selectable && event.detail > 0) {
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.containsNode(button, true)) return;
      }
      let copied = false;
      try {
        await navigator.clipboard.writeText(getCopyText());
        copied = true;
      } catch { /* Report clipboard errors on the copy icon. */ }
      clearTimeout(copyFeedbackTimers.get(feedbackButton));
      feedbackButton.classList.toggle('copied', copied);
      feedbackButton.title = copied ? 'Copied' : 'Copy failed';
      copyFeedbackTimers.set(feedbackButton, setTimeout(() => {
        feedbackButton.classList.remove('copied');
        feedbackButton.title = feedbackButton.getAttribute('aria-label');
      }, COPY_RESET_DELAY_MS));
    });
  };

  const sendWalkthroughStateToFrame = (frame, state) => {
    if (!frame?.contentWindow) return;
    frame.contentWindow.postMessage({
      type: 'widget-walkthrough-state',
      ...state,
    }, window.location.origin);
  };

  const setWalkthroughBodyContent = (body, html) => {
    body.innerHTML = html;
    // MathJax only auto-scans the page once on load; slide content
    // swapped in afterward needs an explicit re-typeset or any math in
    // it never renders. Optional-chained since MathJax's script is
    // deferred and may not be ready yet on an early slide change — in
    // that case this is just a no-op, not a lasting broken state.
    window.MathJax?.typesetPromise?.([body]);
  };

  const animateWalkthroughBody = (body, html, shouldAnimate) => {
    body._walkthroughAnimationToken = (body._walkthroughAnimationToken || 0) + 1;
    const animationToken = body._walkthroughAnimationToken;
    const clearAnimationClasses = () => {
      body.classList.remove(
        'animate__animated',
        'article-walkthrough-body-enter',
        'article-walkthrough-body-exit'
      );
    };

    if (!shouldAnimate) {
      clearAnimationClasses();
      setWalkthroughBodyContent(body, html);
      return;
    }

    const finishEnter = () => {
      if (body._walkthroughAnimationToken !== animationToken) return;
      clearAnimationClasses();
      body.removeEventListener('animationend', finishEnter);
    };

    const finishExit = () => {
      if (body._walkthroughAnimationToken !== animationToken) return;
      body.removeEventListener('animationend', finishExit);
      clearAnimationClasses();
      setWalkthroughBodyContent(body, html);
      void body.offsetWidth;
      body.classList.add('animate__animated', 'article-walkthrough-body-enter');
      body.addEventListener('animationend', finishEnter);
    };

    clearAnimationClasses();
    void body.offsetWidth;
    body.classList.add('animate__animated', 'article-walkthrough-body-exit');
    body.addEventListener('animationend', finishExit);
  };

  const walkthroughStates = [];
  let activeWalkthrough = null;

  const getBestWalkthroughState = () => {
    if (activeWalkthrough && document.body.contains(activeWalkthrough.walkthrough)) {
      return activeWalkthrough;
    }

    const viewportCenter = window.innerHeight / 2;
    let bestState = null;
    let bestDistance = Number.POSITIVE_INFINITY;

    walkthroughStates.forEach((state) => {
      if (!document.body.contains(state.walkthrough)) return;
      const rect = state.walkthrough.getBoundingClientRect();
      const clampedCenter = Math.min(Math.max(viewportCenter, rect.top), rect.bottom);
      const distance = Math.abs(clampedCenter - viewportCenter);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestState = state;
      }
    });

    return bestState;
  };

  // A walkthrough's right column: each slide's `::: right` content (see
  // filters/widgets.lua), with {{name}} / {{name:digits}} placeholders
  // filled from the live values its widget posts (widget-values
  // messages, below). Math is typeset off-screen and swapped in, so raw
  // TeX never flashes while values change every frame; updates coalesce
  // to the latest values while a typeset is in flight.
  const RIGHT_PLACEHOLDER = /\{\{\s*([A-Za-z_]\w*)\s*(?::\s*(\d+))?\s*\}\}/g;
  const rightColumnByWalkthrough = new WeakMap();

  const formatRightValue = (value, digits) => {
    const fixed = Number(value).toFixed(digits);
    // No "-0.00" for values that round to zero.
    return /^-0(\.0+)?$/.test(fixed) ? fixed.slice(1) : fixed;
  };

  const createRightColumn = (walkthrough) => {
    const copy = walkthrough.querySelector('.article-walkthrough-copy');
    if (!copy) return null;
    const el = document.createElement('div');
    el.className = 'widget-equation-readout';
    copy.appendChild(el);
    const staging = document.createElement('div');
    staging.className = 'widget-equation-readout';
    staging.setAttribute('aria-hidden', 'true');
    staging.style.cssText = 'position: absolute; left: -9999px; top: 0; visibility: hidden;';
    document.body.appendChild(staging);

    let template = '';
    const values = {};
    let wanted = '';
    let shown = null;
    let busy = false;

    const fill = () => template.replace(RIGHT_PLACEHOLDER, (match, name, digits) => (
      name in values ? formatRightValue(values[name], digits === undefined ? 2 : Number(digits)) : '?'
    ));

    const pump = async () => {
      if (busy) return;
      busy = true;
      try {
        while (shown !== wanted) {
          const html = wanted;
          const mathJax = window.MathJax;
          if (!mathJax?.typesetPromise || !mathJax.startup?.promise) {
            // MathJax's script is deferred: show the source for now and
            // try again shortly.
            el.innerHTML = html;
            shown = html;
            setTimeout(() => {
              shown = null;
              pump();
            }, 250);
            break;
          }
          mathJax.typesetClear?.([staging]);
          staging.innerHTML = html;
          mathJax.startup.promise = mathJax.startup.promise
            .then(() => mathJax.typesetPromise([staging]))
            .catch(() => {});
          await mathJax.startup.promise;
          mathJax.typesetClear?.([el]);
          el.replaceChildren(...staging.childNodes);
          shown = html;
        }
      } finally {
        busy = false;
      }
    };

    const update = () => {
      wanted = fill();
      pump();
    };

    return {
      setTemplate(html) {
        template = html || '';
        update();
      },
      setValues(next) {
        Object.assign(values, next);
        update();
      },
    };
  };

  const initializeWalkthroughs = (root) => {
    root.querySelectorAll('.article-walkthrough').forEach((walkthrough) => {
      const slideTemplates = Array.from(
        walkthrough.querySelectorAll('template[data-walkthrough-slide]')
      ).map((template) => {
        const content = template.content.cloneNode(true);
        const rightTemplate = content.querySelector('template[data-slide-right]');
        const right = rightTemplate ? rightTemplate.innerHTML : '';
        rightTemplate?.remove();
        const holder = document.createElement('div');
        holder.append(content);
        return {
          key: template.dataset.slideKey,
          section: template.dataset.slideSection,
          index: Number(template.dataset.slideIndex || '0'),
          html: holder.innerHTML,
          right,
        };
      });
      if (slideTemplates.length === 0) return;
      const rightColumn = slideTemplates.some((slide) => slide.right)
        ? createRightColumn(walkthrough)
        : null;
      if (rightColumn) rightColumnByWalkthrough.set(walkthrough, rightColumn);

      slideTemplates.sort((a, b) => a.index - b.index);

      const body = walkthrough.querySelector('.article-walkthrough-copy-body');
      const status = walkthrough.querySelector('[data-walkthrough-status]');
      const prevButton = walkthrough.querySelector('[data-action="prev"]');
      const nextButton = walkthrough.querySelector('[data-action="next"]');
      const frame = walkthrough.querySelector('iframe[data-widget-src]');
      if (!body || !status || !prevButton || !nextButton) return;

      let activeIndex = 0;
      const shakeButton = (button) => {
        button.classList.remove('animate__animated', 'animate__headShake');
        void button.offsetWidth;
        button.classList.add('animate__animated', 'animate__headShake');
        button.addEventListener('animationend', () => {
          button.classList.remove('animate__animated', 'animate__headShake');
        }, { once: true });
      };

      const syncControls = () => {
        const hasPrev = activeIndex > 0;
        const hasNext = activeIndex < slideTemplates.length - 1;
        prevButton.classList.toggle('is-disabled', !hasPrev);
        nextButton.classList.toggle('is-disabled', !hasNext);
        prevButton.setAttribute('aria-disabled', hasPrev ? 'false' : 'true');
        nextButton.setAttribute('aria-disabled', hasNext ? 'false' : 'true');
        status.textContent = (activeIndex + 1) + '/' + slideTemplates.length;
      };

      const syncWidget = (currentSlide, previousSlide) => {
        if (!frame) return;
        sendWalkthroughStateToFrame(frame, {
          section: currentSlide.section,
          slide: currentSlide.index,
          slideKey: currentSlide.key,
          previousSlide: previousSlide?.index ?? null,
          previousSlideKey: previousSlide?.key ?? null,
          direction: previousSlide ? Math.sign(currentSlide.index - previousSlide.index) : 0,
          totalSlides: slideTemplates.length,
        });
      };

      const renderSlide = (nextIndex, shouldAnimate) => {
        if (nextIndex < 0 || nextIndex >= slideTemplates.length || nextIndex === activeIndex) {
          return;
        }

        const previousSlide = slideTemplates[activeIndex];
        const currentSlide = slideTemplates[nextIndex];
        activeIndex = nextIndex;
        syncControls();
        syncWidget(currentSlide, previousSlide);
        rightColumn?.setTemplate(currentSlide.right);
        animateWalkthroughBody(body, currentSlide.html, shouldAnimate);
      };

      const walkthroughState = {
        walkthrough,
        getIndex: () => activeIndex,
        goTo(index) {
          renderSlide(Math.min(Math.max(index, 0), slideTemplates.length - 1), false);
        },
        renderPrev() {
          if (prevButton.classList.contains('is-disabled')) {
            shakeButton(prevButton);
            return;
          }
          renderSlide(activeIndex - 1, true);
        },
        renderNext() {
          if (nextButton.classList.contains('is-disabled')) {
            shakeButton(nextButton);
            return;
          }
          renderSlide(activeIndex + 1, true);
        },
      };

      walkthrough.addEventListener('mouseenter', () => {
        activeWalkthrough = walkthroughState;
      });
      walkthrough.addEventListener('mouseleave', () => {
        if (activeWalkthrough === walkthroughState) {
          activeWalkthrough = null;
        }
      });
      walkthrough.addEventListener('focusin', () => {
        activeWalkthrough = walkthroughState;
      });

      prevButton.addEventListener('click', () => {
        if (prevButton.classList.contains('is-disabled')) {
          shakeButton(prevButton);
          return;
        }
        renderSlide(activeIndex - 1, true);
      });

      nextButton.addEventListener('click', () => {
        if (nextButton.classList.contains('is-disabled')) {
          shakeButton(nextButton);
          return;
        }
        renderSlide(activeIndex + 1, true);
      });

      frame?.addEventListener('load', () => {
        syncWidget(slideTemplates[activeIndex], null);
      });

      setWalkthroughBodyContent(body, slideTemplates[0].html);
      rightColumn?.setTemplate(slideTemplates[0].right);
      syncControls();
      syncWidget(slideTemplates[0], null);
      walkthroughStates.push(walkthroughState);
    });
  };

  // Everything that sets up article content, so it can run again on a
  // new version of the article swapped in place (dgett live reload,
  // below). With deferFrames, widget iframes are left unloaded and the
  // returned function starts them, so they load once, after the swap.
  const initArticleContent = (root, { deferFrames = false } = {}) => {
    root.querySelectorAll('pre').forEach((pre) => {
      const codeBlock = pre.querySelector('code');
      if (!codeBlock) return;
      const copyTargets = Array.from(codeBlock.querySelectorAll('.copy-target'));
      const frame = document.createElement('div');
      frame.className = 'code-frame';

      pre.parentNode.insertBefore(frame, pre);
      frame.appendChild(pre);

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'feature-button copy-button';

      // Each hunk (a run of removed lines, the added lines right after
      // it, or both) reads as plain code under a hunk-header line,
      // "@@ −N +M @@": removed lines hidden, added lines unmarked. Clicking
      // the header shows the hunk as a diff (removed lines in red, added
      // lines in green) and the copy button then copies only its added
      // lines. Blocks with %%copy targets%% are shown as written.
      const hunks = [];
      if (copyTargets.length === 0) {
        codeBlock.querySelectorAll('.line-remove, .line-add').forEach((group) => {
          const isRemove = group.classList.contains('line-remove');
          if (!isRemove && group.previousSibling?.classList?.contains('line-remove')) return;
          const next = group.nextSibling;
          const remove = isRemove ? group : null;
          const add = isRemove ? (next?.classList?.contains('line-add') ? next : null) : group;
          hunks.push({ remove, add });
        });
      }

      const rowsOf = (group) => (group ? Array.from(group.querySelectorAll('.diff-line')) : []);
      const setHunkExpanded = (hunk, expanded) => {
        hunk.expanded = expanded;
        hunk.remove?.classList.toggle('is-folded', !expanded);
        hunk.add?.classList.toggle('is-plain', !expanded);
        hunk.fold.setAttribute('aria-expanded', String(expanded));
        hunk.hint.textContent = expanded ? hunk.hideText : hunk.showText;
      };

      hunks.forEach((hunk) => {
        const removed = rowsOf(hunk.remove);
        const added = rowsOf(hunk.add);
        const indent = [...removed, ...added]
          .map((row) => {
            const marker = row.querySelector('.line-diff-marker');
            const text = row.textContent.slice(marker ? marker.textContent.length : 0);
            return text.trim() === '' ? null : text.match(/^[ \t]*/)[0];
          })
          .filter((value) => value !== null)
          .reduce((shortest, value) => (shortest === null || value.length < shortest.length ? value : shortest), null) ?? '';
        const plural = (count) => (count === 1 ? '' : 's');
        hunk.showText = removed.length > 0
          ? `show ${removed.length} removed line${plural(removed.length)}`
          : 'reveal';
        hunk.hideText = 'hide';

        // "@@ −N +M @@" (the head), then a hint on hover: show/reveal, or hide.
        const fold = document.createElement('span');
        fold.className = 'diff-fold';
        fold.setAttribute('role', 'button');
        fold.tabIndex = 0;
        const head = document.createElement('span');
        head.className = 'diff-fold-head';
        head.append(indent, '@@');
        if (removed.length > 0) {
          const del = document.createElement('span');
          del.className = 'diff-fold-del';
          del.textContent = `\u2212${removed.length}`;
          head.append(' ', del);
        }
        if (added.length > 0) {
          const add = document.createElement('span');
          add.className = 'diff-fold-add';
          add.textContent = `+${added.length}`;
          head.append(' ', add);
        }
        head.append(' @@');
        const hint = document.createElement('span');
        hint.className = 'diff-fold-hint';
        const newline = document.createElement('span');
        newline.className = 'diff-fold-newline';
        newline.textContent = '\n';
        fold.append(head, hint, newline);
        hunk.fold = fold;
        hunk.hint = hint;

        const first = hunk.remove ?? hunk.add;
        first.parentNode.insertBefore(fold, first);
        setHunkExpanded(hunk, false);

        const toggle = () => {
          setHunkExpanded(hunk, !hunk.expanded);
          refreshCopyMode();
        };
        fold.addEventListener('click', toggle);
        fold.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          toggle();
        });
      });

      // The added lines of the expanded hunks: what the button copies,
      // when there are any.
      const expandedAdds = () => hunks.filter((hunk) => hunk.expanded && hunk.add).map((hunk) => hunk.add);
      const copyTitle = () => (expandedAdds().length > 0 ? 'Copy added lines' : 'Copy code block');
      const textWithoutMarkers = (element) => {
        const clone = element.cloneNode(true);
        clone.querySelectorAll('.line-diff-marker').forEach((marker) => marker.remove());
        return clone.textContent;
      };

      hunks.forEach(({ add }) => {
        if (!add) return;
        add.setAttribute('role', 'button');
        add.tabIndex = 0;
        attachFeatureCopyButton(add, () => textWithoutMarkers(add).replace(/\n$/, ''), 'Copy added lines', {
          selectable: true,
          feedbackButton: button,
        });
      });

      const getCopyText = () => {
        if (copyTargets.length > 0) {
          return copyTargets.map((target) => decodeCopyValue(target.dataset.copyB64)).join('\n');
        }
        const adds = expandedAdds();
        if (adds.length > 0) {
          return adds.map((group) => textWithoutMarkers(group).replace(/\n$/, '')).join('\n');
        }
        const clone = codeBlock.cloneNode(true);
        clone.querySelectorAll('.line-diff-marker, .line-remove, .diff-fold').forEach((node) => node.remove());
        return clone.textContent;
      };

      const refreshCopyMode = () => {
        const title = copyTitle();
        button.title = title;
        button.setAttribute('aria-label', title);
      };

      attachFeatureCopyButton(button, getCopyText, copyTitle);

      frame.appendChild(button);

      if (copyTargets.length > 0) {
        // %%copy targets%% flash when the pointer enters the block.
        frame.addEventListener('mouseenter', () => {
          copyTargets.forEach((target) => {
            target.classList.remove('animate__animated', 'animate__flash');
            void target.offsetWidth;
            target.classList.add('animate__animated', 'animate__flash');
            target.addEventListener('animationend', () => {
              target.classList.remove('animate__animated', 'animate__flash');
            }, { once: true });
          });
        });
      } else {
        // Otherwise hovering the button brightens what it copies: the
        // added lines of the expanded hunks, or else the whole block.
        const copyHoverTargets = () => {
          const adds = expandedAdds();
          return adds.length > 0 ? adds : [frame];
        };
        button.addEventListener('mouseenter', () => {
          copyHoverTargets().forEach((target) => target.classList.add('is-copy-hover'));
        });
        button.addEventListener('mouseleave', () => {
          frame.querySelectorAll('.is-copy-hover').forEach((target) => target.classList.remove('is-copy-hover'));
          frame.classList.remove('is-copy-hover');
        });
      }
    });

    // Section links: hovering a heading with an id shows a link icon;
    // clicking the heading puts #id in the address bar, scrolls to it and
    // copies the full URL. Ids are explicit in the markdown ({#formula-for-x})
    // so the links stay stable.
    const HEADING_LINK_ICON = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244"/></svg>';
    const HEADING_COPIED_ICON = '<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.5" stroke="currentColor" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m4.5 12.75 6 6 9-13.5"/></svg>';
    root.querySelectorAll('article[data-article-page] :is(h2, h3, h4, h5, h6)[id]').forEach((heading) => {
      const link = document.createElement('a');
      link.className = 'heading-anchor';
      link.href = '#' + heading.id;
      link.title = 'Copy link to this section';
      link.setAttribute('aria-label', 'Copy link to this section');
      link.innerHTML = HEADING_LINK_ICON;
      heading.classList.add('has-heading-anchor');
      heading.appendChild(link);

      let resetTimer = null;
      heading.addEventListener('click', async (event) => {
        if (event.target.closest('a') && event.target.closest('a') !== link) return;
        event.preventDefault();
        const hash = '#' + heading.id;
        if (location.hash !== hash) history.pushState(null, '', hash);
        heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        try {
          await navigator.clipboard.writeText(location.origin + location.pathname + location.search + hash);
          link.innerHTML = HEADING_COPIED_ICON;
          link.classList.add('copied');
          link.title = 'Link copied';
        } catch {
          link.title = 'Copy failed';
        }
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          link.innerHTML = HEADING_LINK_ICON;
          link.classList.remove('copied');
          link.title = 'Copy link to this section';
        }, 1500);
      });
    });

    root.querySelectorAll('a').forEach((link) => {
      const image = link.querySelector('img[data-full-src]');
      if (!image) return;

      link.classList.add('zoomable-image');
      const openFromImage = (event) => {
        event.preventDefault();
        event.stopPropagation();
        openLightbox(image.dataset.fullSrc || link.href, image.alt);
      };

      link.addEventListener('click', openFromImage);
      image.addEventListener('click', openFromImage);
    });

    root.querySelectorAll('code:not(pre code)').forEach((codeEl) => {
      codeEl.addEventListener('dblclick', (event) => {
        event.preventDefault();
        const range = document.createRange();
        range.selectNodeContents(codeEl);
        const selection = window.getSelection();
        if (!selection) return;
        selection.removeAllRanges();
        selection.addRange(range);
      });
    });

    const framesToStart = [];
    root.querySelectorAll('iframe[data-widget-src]').forEach((frame) => {
      const figure = frame.closest('.widget-frame');
      if (figure) {
        const hiddenReplacement = document.createElement('div');
        hiddenReplacement.className = 'widget-frame-hidden';
        hiddenReplacement.innerHTML =
          '<p class="widget-frame-hidden-text"></p>' +
          '<button class="feature-button widget-frame-hidden-toggle" type="button" aria-label="Show Widget" title="Show Widget">' +
          WIDGET_SHOW_ICON +
          '</button>';
        hiddenReplacement.querySelector('.widget-frame-hidden-text').textContent = figure.dataset.widgetDescription || '';
        hiddenReplacement.querySelector('.widget-frame-hidden-toggle')?.addEventListener('click', () => {
          setWidgetHidden(figure, false);
        });
        figure.appendChild(hiddenReplacement);

        const progress = document.createElement('div');
        progress.className = 'widget-scroll-progress is-hidden';
        progress.setAttribute('aria-hidden', 'true');
        progress.innerHTML = '<div class="widget-scroll-progress-bar"></div>';
        figure.appendChild(progress);
        syncEmbeddedWidgetProgressPosition(frame, progress);

        frame.addEventListener('load', () => {
          figure.classList.add('is-loaded');
          if (frame.contentWindow) {
            widgetProgressByWindow.set(frame.contentWindow, progress);
            widgetProgressStateByWindow.set(frame.contentWindow, {
              value: 0,
              idleTimer: null,
            });
            widgetFrameByWindow.set(frame.contentWindow, figure);
          }
          syncEmbeddedWidgetProgressPosition(frame, progress);
        });

        if (typeof ResizeObserver !== 'undefined') {
          const observer = new ResizeObserver(() => {
            syncEmbeddedWidgetProgressPosition(frame, progress);
          });
          observer.observe(frame);
          observer.observe(figure);
        }
      }
      figure?.classList.remove('is-loaded');
      framesToStart.push(frame);
    });

    initializeWalkthroughs(root);

    const startFrames = () => {
      framesToStart.forEach((frame) => {
        frame.src = frame.dataset.widgetSrc;
      });
    };
    if (!deferFrames) startFrames();
    return startFrames;
  };

  initArticleContent(document);

  // Sites add their own things to the article (links, counters, ...) here: the event fires once the
  // features are set up, and again on each article a live reload swaps in (detail.article is the new one).
  const announceArticle = (article, reloaded) => {
    document.dispatchEvent(new CustomEvent('article-ready', { detail: { article, reloaded } }));
  };
  announceArticle(articleEl, false);

  lightbox.addEventListener('click', (event) => {
    event.preventDefault();
    closeLightbox();
  });

  widgetPageOverlay?.addEventListener('click', (event) => {
    if (event.target === widgetPageOverlay) {
      closeWidgetPageOverlay();
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const isEditableTarget = target instanceof HTMLElement && (
      target.isContentEditable
      || target.tagName === 'INPUT'
      || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT'
    );

    if (!isEditableTarget && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const walkthroughState = getBestWalkthroughState();
      if (walkthroughState && event.key === 'ArrowLeft') {
        event.preventDefault();
        walkthroughState.renderPrev();
        return;
      }
      if (walkthroughState && event.key === 'ArrowRight') {
        event.preventDefault();
        walkthroughState.renderNext();
        return;
      }
    }

    if (event.key === 'Escape' && lightbox.classList.contains('lightbox-open')) {
      closeLightbox();
    }
    if (event.key === 'Escape' && widgetPageOverlay?.classList.contains('widget-page-overlay-open')) {
      closeWidgetPageOverlay();
    }
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'widget-shell-toggle-expanded') return;

    if (widgetPageOverlay?.classList.contains('widget-page-overlay-open')) {
      closeWidgetPageOverlay(event.data?.src || null);
      return;
    }

    if (event.data?.src) {
      openWidgetPageOverlay(event.data.src, widgetFrameByWindow.get(event.source) ?? null);
    }
  });


  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'widget-shell-source-progress') return;

    const progress = widgetProgressByWindow.get(event.source);
    const progressBar = progress?.querySelector('.widget-scroll-progress-bar');
    if (!progress || !progressBar) return;
    const state = widgetProgressStateByWindow.get(event.source);

    const isVisible = !!event.data.active && !!event.data.scrollable;
    progress.classList.toggle('is-hidden', !isVisible || !!event.data.atTop || !!event.data.atBottom);
    progress.classList.toggle('is-ready', isVisible);
    if (!isVisible) {
      progress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
      delete progress.dataset.idleEdgeState;
      clearWidgetProgressIdleTimer(state);
    }
    progressBar.style.height = isVisible
      ? ((event.data.progress || 0) * 100) + '%'
      : '0';
    if (!state || !isVisible) return;
    state.value = Math.min(Math.max(event.data.progress || 0, 0), 1);
    if (event.data.atTop || event.data.atBottom) {
      progress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
      delete progress.dataset.idleEdgeState;
      clearWidgetProgressIdleTimer(state);
      return;
    }
    progress.classList.remove('is-idle-wiped-top', 'is-idle-wiped-bottom');
    scheduleWidgetProgressFade(progress, state);
  });

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'widget-shell-set-hidden' || !event.data?.hidden) return;

    const figure = widgetFrameByWindow.get(event.source)
      || (event.source === widgetPageOverlayFrame?.contentWindow ? expandedWidgetSourceFigure : null);
    if (!figure) return;

    closeWidgetPageOverlay();
    setWidgetHidden(figure, true);
  });

  // Live values from a walkthrough's widget, for its right column's
  // {{name}} placeholders: { type: 'widget-values', values: { x: 1.2 } }.
  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type !== 'widget-values') return;
    const figure = widgetFrameByWindow.get(event.source);
    const walkthrough = figure?.closest('.article-walkthrough');
    const rightColumn = walkthrough ? rightColumnByWalkthrough.get(walkthrough) : null;
    rightColumn?.setValues(event.data.values || {});
  });

  window.addEventListener('resize', () => {
    document.querySelectorAll('iframe[data-widget-src]').forEach((frame) => {
      const figure = frame.closest('.widget-frame');
      const progress = figure?.querySelector('.widget-scroll-progress');
      syncEmbeddedWidgetProgressPosition(frame, progress);
    });
  });

  // Display math wider than the article column (e.g. two equations on
  // one row, on a phone) is shrunk to fit, down to 60%; anything wider
  // still scrolls sideways. Re-measured on resize.
  const MIN_MATH_SCALE = 0.6;
  const fitDisplayMath = (root) => {
    root.querySelectorAll('article mjx-container[display="true"]').forEach((math) => {
      if (math.closest('.article-walkthrough, .step-math')) return;
      math.style.fontSize = math.dataset.fitFontSize ?? '';
      if (math.dataset.fitFontSize === undefined) math.dataset.fitFontSize = math.style.fontSize;
      math.style.overflowX = '';
      const available = math.clientWidth;
      const needed = math.scrollWidth;
      if (!available || needed <= available + 1) return;
      const scale = Math.max(MIN_MATH_SCALE, (available / needed) * 0.98);
      math.style.fontSize = (parseFloat(getComputedStyle(math).fontSize) * scale) + 'px';
      if (math.scrollWidth > math.clientWidth + 1) math.style.overflowX = 'auto';
    });
  };
  const fitDisplayMathWhenTypeset = (root) => {
    window.MathJax?.startup?.promise?.then(() => fitDisplayMath(root));
  };
  fitDisplayMathWhenTypeset(document);
  let fitMathFrame = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(fitMathFrame);
    fitMathFrame = requestAnimationFrame(() => fitDisplayMath(document));
  });

  window.addEventListener('scroll', () => {
    syncScrollProgress();
    handleScrollProgressActivity();
  }, { passive: true });
  window.addEventListener('resize', syncScrollProgress);
  syncScrollProgress();
  scheduleProgressFade();

  // dgett live reload, in place: instead of reloading, fetch the new
  // version of the page, set it up and typeset it off-screen, then swap
  // the article in one frame, keeping the reader's spot and each
  // walkthrough's slide. A change outside the article (CSS, JS, nav, head)
  // falls back to a normal reload.
  const assetSignature = (doc) => [
    ...[...doc.querySelectorAll('link[rel~="stylesheet"][href], script[src]')]
      .map((el) => el.getAttribute('href') || el.getAttribute('src'))
      .filter((url) => !/^https?:/.test(url)),
    ...[...doc.querySelectorAll('head style:not([id])')].map((el) => el.textContent),
  ].join('\n');
  const loadedAssets = assetSignature(document);
  const sidebarText = (doc) => doc.querySelector('.page-sidebar')?.textContent.trim() ?? '';

  // The reader's spot: the first block (descending into tall ones) whose
  // bottom is below the top of the viewport, as a path of child indexes
  // counted from the nearest heading with an id before it.
  const readingPosition = (article) => {
    let parent = article;
    const path = [];
    let element = null;
    while (parent) {
      const children = [...parent.children];
      const index = children.findIndex((child) => child.getBoundingClientRect().bottom > 0);
      if (index < 0) break;
      element = children[index];
      path.push(index);
      const rect = element.getBoundingClientRect();
      parent = rect.height > window.innerHeight / 2 && element.children.length && !element.matches('mjx-container, iframe, figure, svg')
        ? element
        : null;
    }
    if (!element) return null;
    // Re-anchor the first level on a heading id, so blocks added or
    // removed earlier in the article don't shift it.
    const top = [...article.children];
    let headingIndex = -1;
    for (let i = path[0]; i >= 0; i -= 1) {
      if (top[i].matches('[id]:is(h1, h2, h3, h4, h5, h6)')) {
        headingIndex = i;
        break;
      }
    }
    return {
      headingId: headingIndex >= 0 ? top[headingIndex].id : null,
      path: [headingIndex >= 0 ? path[0] - headingIndex : path[0], ...path.slice(1)],
      offset: element.getBoundingClientRect().top,
    };
  };
  const findPosition = (article, position) => {
    const top = [...article.children];
    let index = position.path[0];
    if (position.headingId) {
      const heading = top.findIndex((child) => child.id === position.headingId);
      if (heading < 0) return null;
      index += heading;
    }
    let element = top[Math.min(index, top.length - 1)];
    for (const childIndex of position.path.slice(1)) {
      const next = element?.children[childIndex];
      if (!next) break;
      element = next;
    }
    return element || null;
  };

  const swapInLatestVersion = async () => {
    const response = await fetch(location.href, { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('fetch ' + response.status);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const nextArticle = doc.querySelector('main article');
    if (!nextArticle || assetSignature(doc) !== loadedAssets || sidebarText(doc) !== sidebarText(document)) {
      throw new Error('changed outside the article');
    }

    const staging = document.createElement('div');
    staging.setAttribute('aria-hidden', 'true');
    staging.style.cssText = 'position:absolute;left:-100000px;top:0;visibility:hidden;pointer-events:none;width:'
      + articleEl.getBoundingClientRect().width + 'px';
    articleEl.parentElement.appendChild(staging);
    const fresh = document.importNode(nextArticle, true);
    staging.appendChild(fresh);
    announceArticle(fresh, true);

    try {
      const slideIndexes = walkthroughStates
        .filter((state) => articleEl.contains(state.walkthrough))
        .map((state) => state.getIndex());
      const startFrames = initArticleContent(fresh, { deferFrames: true });
      walkthroughStates
        .filter((state) => fresh.contains(state.walkthrough))
        .forEach((state, i) => {
          if (slideIndexes[i]) state.goTo(slideIndexes[i]);
        });
      const mathJax = window.MathJax;
      if (mathJax?.typesetPromise && mathJax.startup?.promise) {
        mathJax.startup.promise = mathJax.startup.promise
          .then(() => mathJax.typesetPromise([fresh]));
        await mathJax.startup.promise;
      }
      // Images get a moment to decode, but lazy ones off-screen may never
      // load, so don't wait on them for long.
      await Promise.race([
        Promise.all([...fresh.querySelectorAll('img')]
          .map((image) => image.decode?.().catch(() => {}))),
        new Promise((resolve) => setTimeout(resolve, 800)),
      ]);

      // From here to the scroll correction runs in one frame.
      const position = readingPosition(articleEl);
      const oldArticle = articleEl;
      oldArticle.replaceWith(fresh);
      articleEl = fresh;
      fitDisplayMath(fresh);
      walkthroughStates.splice(0, walkthroughStates.length,
        ...walkthroughStates.filter((state) => fresh.contains(state.walkthrough)));
      document.title = doc.title;
      const anchor = position && findPosition(fresh, position);
      if (anchor) {
        window.scrollTo({ top: window.scrollY + anchor.getBoundingClientRect().top - position.offset, behavior: 'instant' });
      }
      window.MathJax?.typesetClear?.([oldArticle]);
      startFrames();
      syncScrollProgress();
    } finally {
      staging.remove();
    }
  };

  window.addEventListener('dgett:reload', (event) => {
    if (!articleEl?.matches('[data-article-page]')) return;
    event.preventDefault();
    // Anything that fails or takes too long falls back to a reload.
    let settled = false;
    const fallback = setTimeout(() => {
      if (!settled) location.reload();
    }, 8000);
    swapInLatestVersion()
      .then(() => {
        settled = true;
        clearTimeout(fallback);
      })
      .catch((error) => {
        console.warn('dgett live reload: swap failed, reloading', error);
        location.reload();
      });
  });

});
