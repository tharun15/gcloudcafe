/* blog-enhancements.js — reading progress, copy-code, scroll-to-top, header hide/show, search shortcut, active TOC */
(function () {
  "use strict";

  /* ── Auto-hide Header on Scroll ── */
  function initHeaderScroll() {
    var header = document.querySelector(".header");
    if (!header) return;

    function updateHeaderHeight() {
      if (header) {
        var h = header.offsetHeight || 76;
        document.documentElement.style.setProperty("--header-height", h + "px");
      }
    }
    updateHeaderHeight();
    window.addEventListener("resize", updateHeaderHeight, { passive: true });

    var lastScrollY = window.scrollY || window.pageYOffset;
    var ticking = false;
    var SCROLL_THRESHOLD = 20;

    function onScroll() {
      var navToggle = document.getElementById("nav-toggle");
      if (navToggle && navToggle.checked) return;

      if (!ticking) {
        window.requestAnimationFrame(function () {
          var currentScrollY = window.scrollY || window.pageYOffset;
          if (currentScrollY > SCROLL_THRESHOLD) {
            if (currentScrollY > lastScrollY) {
              header.classList.add("header--hidden");
              document.body.classList.add("header-hidden");
            } else {
              header.classList.remove("header--hidden");
              document.body.classList.remove("header-hidden");
            }
          } else {
            header.classList.remove("header--hidden");
            document.body.classList.remove("header-hidden");
          }
          lastScrollY = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* ── Reading Progress Bar ── */
  function initReadingProgress() {
    var bar = document.getElementById("reading-progress-bar");
    if (!bar) return;

    function update() {
      var article = document.querySelector(".single-post, article, .content");
      if (article) {
        var articleRect = article.getBoundingClientRect();
        var articleTop = articleRect.top + window.scrollY;
        var articleHeight = article.offsetHeight;
        var windowHeight = window.innerHeight;
        var scrollTop = window.scrollY;

        var start = articleTop - 100;
        var end = articleTop + articleHeight - windowHeight;
        if (end <= start) end = start + 1;

        var progress = (scrollTop - start) / (end - start);
        var pct = Math.max(0, Math.min(100, progress * 100));
        bar.style.width = pct + "%";
      } else {
        var scrollTop = window.scrollY || document.documentElement.scrollTop;
        var docHeight =
          document.documentElement.scrollHeight -
          document.documentElement.clientHeight;
        var pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
        bar.style.width = Math.min(100, pct) + "%";
      }
    }

    window.addEventListener("scroll", update, { passive: true });
    update();
  }

  /* ── Developer-Grade Code Blocks with Icons, Tabs, and Glowing Copy ── */
  function initCopyCode() {
    // 1. Immediately bind copy buttons on server-rendered code blocks (Zero Layout Shift, Zero Flicker)
    var existingButtons = document.querySelectorAll(".code-block-wrapper .copy-code-btn");
    existingButtons.forEach(function (btn) {
      if (btn.getAttribute("data-copy-bound") === "true") return;
      btn.setAttribute("data-copy-bound", "true");
      btn.addEventListener("click", function () {
        var wrapper = btn.closest(".code-block-wrapper");
        if (!wrapper) return;
        var codeEl = wrapper.querySelector("pre code") || wrapper.querySelector("pre");
        var text = (codeEl ? (codeEl.innerText || codeEl.textContent) : "").trim();
        if (!navigator.clipboard) {
          fallbackCopy(text, btn);
          return;
        }
        navigator.clipboard.writeText(text).then(function () {
          showCopied(btn);
        }).catch(function () {
          fallbackCopy(text, btn);
        });
      });
    });

    var blocks = document.querySelectorAll("pre");
    if (!blocks.length) return;

    blocks.forEach(function (pre) {
      if (pre.parentNode.classList.contains("code-block-wrapper") || pre.closest(".code-block-wrapper")) return;

      var code = pre.querySelector("code");
      var rawText = (code || pre).innerText || (code || pre).textContent || "";
      var lines = rawText.trim().split("\n");
      var firstLine = (lines[0] || "").trim();

      var lang = "CODE";
      if (code) {
        var match = code.className.match(/(?:lang|language)-(\w+)/);
        if (match && match[1]) {
          lang = match[1].toUpperCase();
        }
      }

      // Check for filename in first line comment: # file.ext, // file.ext, -- file.sql
      var filename = "";
      var fileMatch = firstLine.match(/^(?:#|\/\/|--|\/\*|<!--)\s*([a-zA-Z0-9_.\-\/]+\.[a-zA-Z0-9]+)\s*(?:\*\/|-->)?$/);
      if (fileMatch && fileMatch[1]) {
        filename = fileMatch[1];
      }

      // Tech Icons map
      var iconClass = "fa-solid fa-code";
      var iconColor = "text-sky-400";
      var langLower = (lang + " " + filename).toLowerCase();
      var isTerminal = (
        langLower.includes("bash") ||
        langLower.includes("sh") ||
        langLower.includes("shell") ||
        langLower.includes("zsh") ||
        langLower.includes("terminal") ||
        langLower.includes("console")
      );

      if (isTerminal) {
        iconClass = "fa-solid fa-terminal";
        iconColor = "text-emerald-400";
      } else if (langLower.includes("yaml") || langLower.includes("yml")) {
        iconClass = "fa-solid fa-file-code";
        iconColor = "text-amber-400";
      } else if (langLower.includes("docker")) {
        iconClass = "fa-brands fa-docker";
        iconColor = "text-sky-400";
      } else if (langLower.includes("python") || langLower.includes("py")) {
        iconClass = "fa-brands fa-python";
        iconColor = "text-amber-400";
      } else if (langLower.includes("go")) {
        iconClass = "fa-brands fa-golang";
        iconColor = "text-cyan-400";
      } else if (langLower.includes("terraform") || langLower.includes("hcl") || langLower.includes("tf")) {
        iconClass = "fa-solid fa-cubes";
        iconColor = "text-purple-400";
      } else if (langLower.includes("sql")) {
        iconClass = "fa-solid fa-database";
        iconColor = "text-rose-400";
      } else if (langLower.includes("json")) {
        iconClass = "fa-solid fa-brackets-curly";
        iconColor = "text-yellow-400";
      }

      var wrapper = document.createElement("div");
      wrapper.className = isTerminal
        ? "code-block-wrapper terminal-block-wrapper is-terminal"
        : "code-block-wrapper editor-block-wrapper is-code";
      pre.parentNode.insertBefore(wrapper, pre);

      // Multi-tab / Multi-CLI support inside code snippet
      // Matches: # [kubectl] or # [gcloud] or # [AWS CLI] or # --- TabName ---
      var tabDelimiterRegex = /^[ \t]*(?:#|\/\/|--)\s*(?:\[|---?\s*)([A-Za-z0-9_.\-\s/]+?)(?:\]|\s*---?)[ \t]*$/;
      var tabs = [];
      var currentTabName = "";
      var currentTabLines = [];

      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var tabMatch = line.match(tabDelimiterRegex);
        if (tabMatch && tabMatch[1] && tabMatch[1].trim().length > 0 && !line.includes(".yaml") && !line.includes(".tf") && !line.includes(".json") && !line.includes(".sh")) {
          if (currentTabName && currentTabLines.length > 0) {
            tabs.push({ name: currentTabName, text: currentTabLines.join("\n") });
            currentTabLines = [];
          }
          currentTabName = tabMatch[1].trim();
        } else {
          currentTabLines.push(line);
        }
      }
      if (currentTabName && currentTabLines.length > 0) {
        tabs.push({ name: currentTabName, text: currentTabLines.join("\n") });
      }

      var header = document.createElement("div");
      header.className = isTerminal
        ? "code-block-header terminal-header"
        : "code-block-header editor-header";

      var displayLabel = filename || (isTerminal && lang === "CODE" ? "TERMINAL" : lang);
      var badgeHtml = isTerminal
        ? '<span class="lang-tag terminal-tag"><i class="' + iconClass + ' ' + iconColor + ' mr-1 text-[11px]"></i> ' + escapeHtml(displayLabel) + '</span>'
        : '<span class="lang-tag editor-tag"><i class="' + iconClass + ' ' + iconColor + ' mr-1 text-[11px]"></i> ' + escapeHtml(displayLabel) + '</span>';
      var lineCountHtml = '<span class="line-count-tag ml-2 text-slate-500 dark:text-slate-400 font-mono text-[11px]">' + lines.length + (lines.length === 1 ? ' line' : ' lines') + '</span>';

      if (isTerminal) {
        // Command line terminal styling with terminal traffic lights
        var dotsHtml = '<div class="terminal-dots" aria-hidden="true"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></div>';
        header.innerHTML = '<div class="flex items-center gap-3">' + dotsHtml + badgeHtml + lineCountHtml + '</div>';
      } else {
        // Clean editor styling for non-terminal code (YAML, Python, SQL, etc.) - NO terminal traffic dots
        header.innerHTML = '<div class="flex items-center">' + badgeHtml + lineCountHtml + '</div>';
      }

      var btn = document.createElement("button");
      btn.className = "copy-code-btn blog-focus-ring" + (isTerminal ? " terminal-copy-btn" : " editor-copy-btn");
      btn.setAttribute("aria-label", "Copy code to clipboard");
      btn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
      header.appendChild(btn);

      wrapper.appendChild(header);

      var activeCopyText = rawText;
      if (tabs.length >= 2) {
        var tabBar = document.createElement("div");
        tabBar.className = "code-block-tabs";
        
        tabs.forEach(function (tab, tIdx) {
          var tabBtn = document.createElement("button");
          tabBtn.type = "button";
          tabBtn.className = "code-tab-btn" + (tIdx === 0 ? " is-active" : "");
          tabBtn.textContent = tab.name;
          tabBtn.addEventListener("click", function () {
            tabBar.querySelectorAll(".code-tab-btn").forEach(function(b) { b.classList.remove("is-active"); });
            tabBtn.classList.add("is-active");
            if (code) {
              code.textContent = tab.text;
            } else {
              pre.textContent = tab.text;
            }
            activeCopyText = tab.text;
            var newLines = tab.text.trim().split("\n");
            var lineTag = header.querySelector(".line-count-tag");
            if (lineTag) lineTag.textContent = newLines.length + (newLines.length === 1 ? ' line' : ' lines');
          });
          tabBar.appendChild(tabBtn);
        });

        wrapper.appendChild(tabBar);
        activeCopyText = tabs[0].text;
        if (code) {
          code.textContent = tabs[0].text;
        } else {
          pre.textContent = tabs[0].text;
        }
        var firstTabLines = tabs[0].text.trim().split("\n");
        var lineTag = header.querySelector(".line-count-tag");
        if (lineTag) lineTag.textContent = firstTabLines.length + (firstTabLines.length === 1 ? ' line' : ' lines');
      }

      wrapper.appendChild(pre);

      btn.addEventListener("click", function () {
        var text = activeCopyText;
        if (!navigator.clipboard) {
          fallbackCopy(text, btn);
          return;
        }
        navigator.clipboard.writeText(text).then(function () {
          showCopied(btn);
        }).catch(function () {
          fallbackCopy(text, btn);
        });
      });
    });
  }

  function fallbackCopy(text, btn) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showCopied(btn);
    } catch (err) {}
    document.body.removeChild(ta);
  }

  function showCopied(btn) {
    btn.innerHTML = '<i class="fa-solid fa-check"></i> Copied!';
    btn.classList.add("copied");
    setTimeout(function () {
      btn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
      btn.classList.remove("copied");
    }, 2000);
  }

  /* ── Scroll-to-Top Button ── */
  function initScrollToTop() {
    var btn = document.getElementById("scroll-to-top");
    if (!btn) return;

    function toggle() {
      if ((window.scrollY || document.documentElement.scrollTop) > 400) {
        btn.classList.add("visible");
      } else {
        btn.classList.remove("visible");
      }
    }

    window.addEventListener("scroll", toggle, { passive: true });
    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    toggle();
  }

  /* ── Medium-Style Mini-Bar Table of Contents (Undisturbed Navigation with Floating Tooltips) ── */
  function initActiveTocTracking() {
    var container = document.querySelector(".toc-container, .toc-minibars-container");
    if (!container) return;

    var tocNav = container.querySelector("#TableOfContents");
    if (!tocNav) return;

    var tocLinks = tocNav.querySelectorAll("a");
    if (!tocLinks.length) return;

    var headingsMap = new Map();

    // Transform desktop links into Medium-style undisturbed mini-bars
    tocLinks.forEach(function (link) {
      if (link.classList.contains("toc-link")) return;
      link.classList.add("toc-link");
      var titleText = link.textContent.trim();
      var isSub = !!link.closest("ol ol, ul ul");
      link.classList.add(isSub ? "toc-bar-sub" : "toc-bar-main");
      link.setAttribute("data-title", titleText);
      link.setAttribute("aria-label", titleText);

      // Render mini-bar and tooltip
      link.innerHTML = '<span class="toc-bar-track" aria-hidden="true"><span class="toc-bar"></span></span>' +
                       '<span class="toc-tooltip" role="tooltip">' + titleText + '</span>';

      var href = link.getAttribute("href");
      if (href && href.startsWith("#")) {
        var targetId = decodeURIComponent(href.substring(1));
        var el = document.getElementById(targetId);
        if (el) {
          headingsMap.set(el, link);
        }
      }

      // Smooth scroll with offset for fixed header
      link.addEventListener("click", function (e) {
        var targetHref = link.getAttribute("href");
        if (targetHref && targetHref.startsWith("#")) {
          var targetElem = document.getElementById(decodeURIComponent(targetHref.substring(1)));
          if (targetElem) {
            e.preventDefault();
            var headerOffset = 95;
            var elementPosition = targetElem.getBoundingClientRect().top;
            var offsetPosition = elementPosition + window.pageYOffset - headerOffset;
            window.scrollTo({
              top: offsetPosition,
              behavior: "smooth"
            });
            if (history.pushState) {
              history.pushState(null, null, targetHref);
            }
          }
        }
      });
    });

    if (headingsMap.size === 0) return;

    // Set first heading active by default if at top of page
    if (tocLinks.length > 0 && window.pageYOffset < 300) {
      tocLinks[0].classList.add("is-active");
    }

    if ("IntersectionObserver" in window) {
      var visibleHeadings = new Set();
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            visibleHeadings.add(entry.target);
          } else {
            visibleHeadings.delete(entry.target);
          }
        });

        var topHeading = null;
        var minTop = Infinity;
        visibleHeadings.forEach(function (el) {
          var rect = el.getBoundingClientRect();
          if (rect.top >= -50 && rect.top < minTop) {
            minTop = rect.top;
            topHeading = el;
          }
        });

        if (!topHeading && visibleHeadings.size > 0) {
          topHeading = Array.from(visibleHeadings)[0];
        }

        if (topHeading) {
          var activeLink = headingsMap.get(topHeading);
          if (activeLink && !activeLink.classList.contains("is-active")) {
            tocLinks.forEach(function (l) { l.classList.remove("is-active"); });
            activeLink.classList.add("is-active");
          }
        }
      }, { rootMargin: "-80px 0px -50% 0px", threshold: 0 });

      headingsMap.forEach(function (_, el) {
        observer.observe(el);
      });

      requestAnimationFrame(function () {
        container.classList.add("is-ready");
      });

    // Fade out fixed TOC rail when reader reaches the footer / related posts
    var articleElem = document.querySelector(".single-post");
    var tocRail = document.getElementById("desktop-toc-rail");
    if (articleElem && tocRail) {
      window.addEventListener("scroll", function () {
        var rect = articleElem.getBoundingClientRect();
        if (rect.bottom < 200) {
          tocRail.style.opacity = "0";
          tocRail.style.pointerEvents = "none";
        } else {
          tocRail.style.opacity = "1";
          tocRail.style.pointerEvents = "auto";
        }
      }, { passive: true });
    }
    }
  }

  /* ── Keyboard Search Shortcut & Supercharged Command Center (Ctrl+K / Cmd+K) ── */
  function initCommandPalette() {
    var searchModal = document.getElementById("search-modal") || document.querySelector(".search-modal");
    var searchInput = document.querySelector("[data-search-input]");
    var commandView = document.getElementById("command-palette-default");
    var activeCommandIdx = 0;

    function getCommandItems() {
      if (!commandView) return [];
      return Array.from(commandView.querySelectorAll("[data-command-item]"));
    }

    function updateActiveCommand(index) {
      var items = getCommandItems();
      if (!items.length) return;
      if (index < 0) index = 0;
      if (index >= items.length) index = items.length - 1;
      activeCommandIdx = index;
      items.forEach(function (el, idx) {
        el.classList.toggle("is-selected", idx === activeCommandIdx);
      });
      if (items[activeCommandIdx]) {
        items[activeCommandIdx].scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    function openSearchPalette() {
      var searchTrigger = document.querySelector("[data-target='search-modal'], [data-search-trigger], .search-trigger, [data-target='#search-modal']");
      if (searchTrigger) {
        searchTrigger.click();
      } else if (searchModal) {
        searchModal.classList.add("show");
        searchModal.setAttribute("aria-hidden", "false");
        document.body.style.overflowY = "hidden";
      }
      setTimeout(function () {
        updateActiveCommand(0);
        if (commandView && (!searchInput || !searchInput.value.trim())) {
          commandView.style.display = "";
        }
        var targetInput = searchInput || document.querySelector("[data-search-input]") || document.getElementById("search-modal-input");
        if (targetInput) {
          targetInput.focus();
          targetInput.select();
        }
      }, 50);
    }

    function closeSearchPalette() {
      var closeBtn = document.querySelector("[data-target='close-search-modal']");
      if (closeBtn) {
        closeBtn.click();
      } else if (searchModal) {
        searchModal.classList.remove("show");
        searchModal.setAttribute("aria-hidden", "true");
        document.body.style.overflowY = "";
      }
    }

    // Toggle Modal on Ctrl+K / Cmd+K
    // Use capture phase and stopImmediatePropagation to ensure deterministic toggling and eliminate double-toggle cancellation with theme search.js
    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key && e.key.toLowerCase() === "k") {
        e.preventDefault();
        e.stopImmediatePropagation();
        var isModalOpen = searchModal && searchModal.classList.contains("show");
        if (isModalOpen) {
          closeSearchPalette();
        } else {
          openSearchPalette();
        }
      } else if (e.key === "Escape") {
        var isModalOpen = searchModal && searchModal.classList.contains("show");
        if (isModalOpen) {
          closeSearchPalette();
        }
      }
    }, true);

    if (!searchModal) return;

    // Open event hook (when opened via header search button or hotkey)
    var searchTriggers = document.querySelectorAll("[data-target='search-modal'], [data-search-trigger]");
    searchTriggers.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setTimeout(function () {
          updateActiveCommand(0);
          if (commandView && (!searchInput || !searchInput.value.trim())) {
            commandView.style.display = "";
          }
          var targetInput = searchInput || document.querySelector("[data-search-input]") || document.getElementById("search-modal-input");
          if (targetInput) {
            targetInput.focus();
            targetInput.select();
          }
        }, 50);
      });
    });

    // Command Action Execution
    document.addEventListener("click", function (e) {
      var actionBtn = e.target.closest("[data-command-action]");
      if (!actionBtn) return;
      var action = actionBtn.getAttribute("data-command-action");
      if (action === "toggle-theme") {
        e.preventDefault();
        var htmlEl = document.documentElement;
        var isDark = htmlEl.classList.toggle("dark");
        try {
          localStorage.setItem("theme", isDark ? "dark" : "light");
        } catch (err) {}
        var tsInputs = document.querySelectorAll("[data-theme-switcher], #theme-switcher");
        tsInputs.forEach(function (inp) { inp.checked = isDark; });

        // Update action title visually
        var titleEl = actionBtn.querySelector(".command-item-title");
        if (titleEl) {
          titleEl.textContent = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
        }
        // Smoothly close command palette
        setTimeout(function () {
          var closeBtn = document.querySelector("[data-target='close-search-modal']");
          if (closeBtn) closeBtn.click();
        }, 220);
      } else if (action === "open-proposal") {
        e.preventDefault();
        var closeBtn = document.querySelector("[data-target='close-search-modal']");
        if (closeBtn) closeBtn.click();
        var proposalModal = document.getElementById("author-proposal-modal");
        if (proposalModal) {
          var openBtn = document.getElementById("open-proposal-modal-btn");
          if (openBtn) openBtn.click();
        } else {
          window.location.href = "/authors/#author-proposal-modal";
        }
      }
    });

    // Sync active state on mouse hover
    if (commandView) {
      commandView.addEventListener("mouseover", function (e) {
        var item = e.target.closest("[data-command-item]");
        if (!item) return;
        var items = getCommandItems();
        var idx = items.indexOf(item);
        if (idx !== -1) {
          activeCommandIdx = idx;
          items.forEach(function (el, i) {
            el.classList.toggle("is-selected", i === activeCommandIdx);
          });
        }
      });
    }

    // Keyboard Arrow navigation & Enter execution inside command palette
    if (searchInput) {
      // Toggle command view visibility based on input value
      searchInput.addEventListener("input", function () {
        var val = searchInput.value.trim();
        if (commandView) {
          if (val.length > 0) {
            commandView.style.display = "none";
          } else {
            commandView.style.display = "";
            updateActiveCommand(0);
          }
        }
      });

      searchInput.addEventListener("keydown", function (e) {
        var isModalOpen = searchModal.classList.contains("show");
        if (!isModalOpen) return;

        var val = searchInput.value.trim();
        if (val === "" && commandView && commandView.style.display !== "none") {
          var items = getCommandItems();
          if (!items.length) return;

          if (e.key === "ArrowDown") {
            e.preventDefault();
            var nextIdx = (activeCommandIdx + 1) % items.length;
            updateActiveCommand(nextIdx);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            var prevIdx = (activeCommandIdx - 1 + items.length) % items.length;
            updateActiveCommand(prevIdx);
          } else if (e.key === "Enter") {
            e.preventDefault();
            var currentItem = items[activeCommandIdx];
            if (currentItem) {
              currentItem.click();
            }
          }
        }
      });
    }
  }
  function initPostEngagement() {
    var widget = document.querySelector("[data-post-feedback]");
    if (!widget) return;

    var rawPath = widget.dataset.postFeedback || window.location.pathname;
    var permalink = (rawPath.replace(/\/+$/, "") + "/").toLowerCase();
    var storageKeyUser = "gcloudcafe:reaction:" + permalink;
    var storageKeyCounts = "gcloudcafe:counts:" + permalink;
    var channelName = "gcloudcafe_reactions_" + permalink;

    var slug = permalink.replace(/^\/+|\/+$/g, "").replace(/[^a-z0-9_-]/gi, "_");
    var counterNamespace = "gcloudcafe_reactions";

    var defaultCounts = {
      helpful: 0,
      insightful: 0,
      awesome: 0,
      brewtiful: 0
    };

    var storedCounts = Object.assign({}, defaultCounts);

    function mergeIncomingCounts(incoming, isDecrement) {
      if (!incoming) return;
      Object.keys(defaultCounts).forEach(function (k) {
        if (typeof incoming[k] !== "undefined") {
          var incVal = parseInt(incoming[k]) || 0;
          if (isDecrement) {
            storedCounts[k] = Math.max(0, incVal);
          } else {
            storedCounts[k] = Math.max(storedCounts[k] || 0, incVal);
          }
        }
      });
      try {
        localStorage.setItem(storageKeyCounts, JSON.stringify(storedCounts));
      } catch (e) {}
      updateCountsUI();
    }

    // Load initial counts from localStorage cache or default
    try {
      var cachedCounts = localStorage.getItem(storageKeyCounts);
      if (cachedCounts) {
        mergeIncomingCounts(JSON.parse(cachedCounts), false);
      }
    } catch (e) {}

    // Initialize BroadcastChannel for instant cross-tab / cross-window sync
    var broadcastChannel = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        broadcastChannel = new BroadcastChannel(channelName);
        broadcastChannel.onmessage = function (event) {
          if (event && event.data && event.data.counts) {
            mergeIncomingCounts(event.data.counts, event.data.isDecrement || false);
          }
        };
      } catch (e) {}
    }

    // Listen to localStorage 'storage' event as fallback for cross-window sync
    window.addEventListener("storage", function (e) {
      if (e.key === storageKeyCounts && e.newValue) {
        try {
          mergeIncomingCounts(JSON.parse(e.newValue), false);
        } catch (err) {}
      }
      if (e.key === storageKeyUser) {
        try {
          activeReaction = localStorage.getItem(storageKeyUser) || "";
          updateCountsUI();
        } catch (err) {}
      }
    });

    function saveAndBroadcastCounts(isDecrement) {
      try {
        localStorage.setItem(storageKeyCounts, JSON.stringify(storedCounts));
      } catch (e) {}
      if (broadcastChannel) {
        try {
          broadcastChannel.postMessage({ counts: storedCounts, isDecrement: !!isDecrement });
        } catch (e) {}
      }
    }

    // Initialize Supabase Client dynamically
    var supabase = null;
    function getSupabase() {
      if (supabase) return supabase;
      var url = widget.dataset.supabaseUrl;
      var key = widget.dataset.supabaseKey;
      if ((!url || !key) && window.SUPABASE_CONFIG) {
        url = window.SUPABASE_CONFIG.url;
        key = window.SUPABASE_CONFIG.anonKey;
      }
      if (url && key && window.supabase) {
        supabase = window.supabase.createClient(url, key);
      }
      return supabase;
    }

    var activeReaction = "";
    try {
      activeReaction = localStorage.getItem(storageKeyUser) || "";
    } catch (e) {}

    var reactionBtns = widget.querySelectorAll("[data-reaction-btn]");

    function updateCountsUI() {
      reactionBtns.forEach(function (btn) {
        var type = btn.dataset.reactionBtn;
        var countSpan = btn.querySelector("[data-reaction-count]");
        
        var count = Math.max(0, storedCounts[type] || 0);

        if (countSpan) countSpan.textContent = count;

        if (activeReaction === type) {
          btn.classList.add("border-primary", "bg-primary/10", "text-primary");
          btn.setAttribute("aria-pressed", "true");
        } else {
          btn.classList.remove("border-primary", "bg-primary/10", "text-primary");
          btn.setAttribute("aria-pressed", "false");
        }
      });
    }

    // Fetch updated live counts from cloud persistence (Supabase & CounterAPI)
    function fetchCloudCounts(retryCount) {
      retryCount = retryCount || 0;

      // 1. Supabase Fetch (queries all path variations: /blog/slug/, blog/slug, slug, etc.)
      var client = getSupabase();
      if (client) {
        var cleanSlug = permalink.split('/').filter(Boolean).pop() || "";
        var possiblePaths = Array.from(new Set([
          permalink,
          rawPath,
          permalink.replace(/\/+$/, ""),
          permalink.replace(/^\/+/, ""),
          permalink.replace(/^\/+|\/+$/g, ""),
          cleanSlug,
          "/blog/" + cleanSlug + "/",
          "blog/" + cleanSlug
        ])).filter(Boolean);

        client
          .from('post_reactions')
          .select('helpful_count, insightful_count, awesome_count, brewtiful_count')
          .in('post_path', possiblePaths)
          .then(function (response) {
            if (response && response.data && response.data.length > 0) {
              response.data.forEach(function (row) {
                var dbCounts = {
                  helpful: parseInt(row.helpful_count) || 0,
                  insightful: parseInt(row.insightful_count) || 0,
                  awesome: parseInt(row.awesome_count) || 0,
                  brewtiful: parseInt(row.brewtiful_count) || 0
                };
                mergeIncomingCounts(dbCounts, false);
              });
              saveAndBroadcastCounts(false);
            }
          })
          .catch(function () {});
      }

      // Cloud counts managed primarily via Supabase tables and realtime channels
    }

    function setupRealtime() {
      var client = getSupabase();
      if (client && !widget.dataset.subscribed) {
        widget.dataset.subscribed = "true";
        try {
          client
            .channel('public:post_reactions:' + permalink)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'post_reactions', filter: 'post_path=eq.' + permalink }, function (payload) {
              if (payload && payload.new) {
                var dbCounts = {
                  helpful: parseInt(payload.new.helpful_count) || 0,
                  insightful: parseInt(payload.new.insightful_count) || 0,
                  awesome: parseInt(payload.new.awesome_count) || 0,
                  brewtiful: parseInt(payload.new.brewtiful_count) || 0
                };
                mergeIncomingCounts(dbCounts, false);
                saveAndBroadcastCounts(false);
              }
            })
            .subscribe();
        } catch (e) {}
      }
    }

    function sendIncrement(type) {
      // Increment handled via Supabase RPC

      // 2. Supabase Increment
      var client = getSupabase();
      if (client) {
        client
          .rpc('increment_reaction', { p_post_path: permalink, p_reaction_type: type })
          .then(function () { fetchCloudCounts(); })
          .catch(function () {});
      }
    }

    function sendDecrement(type) {
      // Decrement handled via Supabase RPC

      // 2. Supabase Decrement
      var client = getSupabase();
      if (client) {
        client
          .rpc('decrement_reaction', { p_post_path: permalink, p_reaction_type: type })
          .then(function () { fetchCloudCounts(); })
          .catch(function () {});
      }
    }

    // Load initial counts from local cache first, then fetch live from Cloud persistence
    updateCountsUI();
    fetchCloudCounts();
    setTimeout(setupRealtime, 1000);

    // Re-sync when switching back to browser tab
    window.addEventListener("focus", fetchCloudCounts);

    reactionBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var type = btn.dataset.reactionBtn;
        var oldReaction = activeReaction;

        if (activeReaction === type) {
          // Deselect current reaction
          activeReaction = "";
          try {
            localStorage.removeItem(storageKeyUser);
          } catch (e) {}

          // Optimistically update counts locally
          storedCounts[type] = Math.max(0, (storedCounts[type] || 0) - 1);
          saveAndBroadcastCounts(true);
          updateCountsUI();

          // Persist decrement to Cloud Database
          sendDecrement(type);
        } else {
          // Select new reaction (and remove previous reaction if any)
          activeReaction = type;
          spawnEmojiParticle(btn);
          try {
            localStorage.setItem(storageKeyUser, activeReaction);
          } catch (e) {}

          // Optimistically update counts locally
          if (oldReaction && storedCounts[oldReaction]) {
            storedCounts[oldReaction] = Math.max(0, storedCounts[oldReaction] - 1);
          }
          storedCounts[type] = (storedCounts[type] || 0) + 1;
          saveAndBroadcastCounts(false);
          updateCountsUI();

          // Persist to Cloud Database
          if (oldReaction) {
            sendDecrement(oldReaction);
          }
          sendIncrement(type);
        }
      });
    });
  }

    /* Copy permalink toast */
    var copyBtns = document.querySelectorAll("[data-copy-permalink]");
    copyBtns.forEach(function (copyBtn) {
      copyBtn.addEventListener("click", function () {
        var url = copyBtn.dataset.copyPermalink || window.location.href;

        if (navigator.clipboard) {
          navigator.clipboard.writeText(url).then(function () {
            showToast("Link copied to clipboard! 📋");
          });
        } else {
          showToast("Link copied to clipboard! 📋");
        }
      });
    });

  function spawnEmojiParticle(btn) {
    var emoji = btn.querySelector("span") ? btn.querySelector("span").textContent : "✨";
    var particle = document.createElement("span");
    particle.textContent = emoji;
    particle.style.cssText = "position:absolute;pointer-events:none;font-size:18px;z-index:999;transition:all 0.8s ease-out;opacity:1;";
    
    var rect = btn.getBoundingClientRect();
    particle.style.left = (rect.left + rect.width / 2) + "px";
    particle.style.top = (rect.top + window.scrollY) + "px";
    document.body.appendChild(particle);

    requestAnimationFrame(function () {
      particle.style.transform = "translateY(-40px) scale(1.4)";
      particle.style.opacity = "0";
    });

    setTimeout(function () {
      if (particle.parentNode) particle.parentNode.removeChild(particle);
    }, 850);
  }

  function showToast(message) {
    var existing = document.getElementById("gcloudcafe-toast");
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

    var toast = document.createElement("div");
    toast.id = "gcloudcafe-toast";
    toast.style.cssText = "position:fixed;bottom:24px;right:24px;background:#0f172a;color:#fff;padding:10px 18px;border-radius:12px;font-size:13px;font-weight:600;box-shadow:0 10px 25px -5px rgba(0,0,0,0.3);z-index:9999;transition:all 0.3s ease;opacity:0;transform:translateY(10px);";
    toast.innerHTML = message;
    document.body.appendChild(toast);

    requestAnimationFrame(function () {
      toast.style.opacity = "1";
      toast.style.transform = "translateY(0)";
    });

    setTimeout(function () {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(10px)";
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 2500);
  }

  /* ── Shared Date Formatter ── */
  function formatDate(dateStr) {
    if (!dateStr) return "Just now";
    try {
      var d = new Date(dateStr);
      if (isNaN(d.getTime())) return "Recently";
      var diff = Math.floor((new Date() - d) / 1000);
      if (diff < 60) return "Just now";
      if (diff < 3600) return Math.floor(diff / 60) + "m ago";
      if (diff < 86400) return Math.floor(diff / 3600) + "h ago";
      if (diff < 2592000) return Math.floor(diff / 86400) + "d ago";
      return d.toLocaleDateString();
    } catch (e) {
      return "Recently";
    }
  }

  /* ── Interactive Community Comments System (Supabase Backend) ── */
  function initCommentsSystem() {
    var section = document.getElementById("comments-section");
    if (!section) return;

    var rawPath = window.location.pathname;
    var permalink = (rawPath.replace(/\/+$/, "") + "/").toLowerCase();
    var cleanSlug = permalink.split('/').filter(Boolean).pop() || "";
    var possiblePaths = Array.from(new Set([
      permalink,
      rawPath,
      permalink.replace(/\/+$/, ""),
      permalink.replace(/^\/+/, ""),
      permalink.replace(/^\/+|\/+$/g, ""),
      cleanSlug,
      "/blog/" + cleanSlug + "/",
      "blog/" + cleanSlug
    ])).filter(Boolean);

    var storageKey = "gcloudcafe:comments:" + permalink;

    var comments = [];
    try {
      var raw = localStorage.getItem(storageKey);
      if (raw) {
        comments = JSON.parse(raw);
      }
    } catch (e) {}

    var form = section.querySelector("[data-comment-form]");
    var list = section.querySelector("[data-comments-list]");
    var countBadge = section.querySelector("[data-comments-count-badge]");

    // Initialize Supabase Client
    var supabase = null;
    if (window.SUPABASE_CONFIG && window.supabase) {
      supabase = window.supabase.createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.anonKey);
    }

    function fetchSupabaseComments() {
      if (!supabase) return;

      supabase
        .from('post_comments')
        .select('*')
        .in('post_path', possiblePaths)
        .order('created_at', { ascending: false })
        .then(function (res) {
          if (res && res.data && res.data.length > 0) {
            comments = res.data.map(function (row) {
              return {
                id: row.id,
                author: row.author || "Cloud Practitioner",
                text: row.content || row.text || "",
                date: formatDate(row.created_at),
                likes: row.likes || 0
              };
            });
            saveComments();
            renderComments();
          }
        })
        .catch(function () {});
    }

    function renderComments() {
      if (countBadge) countBadge.textContent = comments.length;
      if (!list) return;

      if (comments.length === 0) {
        list.innerHTML = '<p class="text-sm text-text/70 dark:text-darkmode-text/70 italic py-4">No comments yet. Be the first to start the discussion!</p>';
        return;
      }

      var html = "";
      comments.forEach(function (c, idx) {
        var initial = (c.author || "C").charAt(0).toUpperCase();
        html += '<div class="blog-article-shell border border-border/60 dark:border-darkmode-border/60 p-4 sm:p-5 rounded-2xl bg-body dark:bg-darkmode-body shadow-xs flex gap-3 sm:gap-4 items-start">' +
          '<div class="w-9 h-9 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm shrink-0">' + initial + '</div>' +
          '<div class="flex-1 min-w-0">' +
            '<div class="flex items-center justify-between mb-1">' +
              '<h4 class="text-sm font-bold text-dark dark:text-darkmode-dark">' + escapeHtml(c.author || "Cloud Practitioner") + '</h4>' +
              '<span class="text-[11px] text-text/90 dark:text-darkmode-text/90">' + escapeHtml(c.date || "Just now") + '</span>' +
            '</div>' +
            '<p class="text-sm text-text/90 dark:text-darkmode-text/90 leading-relaxed mb-3">' + escapeHtml(c.text) + '</p>' +
            '<button type="button" data-like-comment="' + idx + '" class="inline-flex items-center gap-1.5 text-xs font-semibold text-text/70 dark:text-darkmode-text/70 hover:text-primary transition-colors cursor-pointer">' +
              '<i class="fa-regular fa-thumbs-up"></i> <span>' + (c.likes || 0) + '</span>' +
            '</button>' +
          '</div>' +
        '</div>';
      });

      list.innerHTML = html;

      /* Attach comment like listeners */
      var likeBtns = list.querySelectorAll("[data-like-comment]");
      likeBtns.forEach(function (btn) {
        btn.addEventListener("click", function () {
          var index = parseInt(btn.dataset.likeComment, 10);
          if (!isNaN(index) && comments[index]) {
            comments[index].likes = (comments[index].likes || 0) + 1;
            saveComments();
            renderComments();

            if (supabase && comments[index].id) {
              supabase
                .from('post_comments')
                .update({ likes: comments[index].likes })
                .eq('id', comments[index].id)
                .then(function(){}).catch(function(){});
            }
          }
        });
      });
    }

    function saveComments() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(comments));
      } catch (e) {}
    }

    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var authorInput = document.getElementById("comment-author-input");
        var textInput = document.getElementById("comment-text-input");

        var author = authorInput ? authorInput.value.trim() : "";
        var text = textInput ? textInput.value.trim() : "";

        if (!text) return;

        var newComment = {
          id: "c_" + Date.now(),
          author: author || "Cloud Practitioner",
          text: text,
          date: "Just now",
          likes: 0
        };

        comments.unshift(newComment);
        saveComments();
        renderComments();

        if (textInput) textInput.value = "";
        showToast("Comment posted! 🚀");

        if (supabase) {
          supabase
            .from('post_comments')
            .insert([{
              post_path: permalink,
              author: author || "Cloud Practitioner",
              content: text,
              likes: 0
            }])
            .then(function (res) {
              if (res.error) {
                console.warn("Supabase comment insert note:", res.error.message);
              } else {
                fetchSupabaseComments();
              }
            });
        }
      });
    }

    renderComments();
    fetchSupabaseComments();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  /* ── Supabase Newsletter Signup ── */
  function initNewsletterSignup() {
    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var forms = document.querySelectorAll("form[data-supabase-subscribe]");

    forms.forEach(function (form) {
      if (form.getAttribute("data-newsletter-bound") === "true") return;
      form.setAttribute("data-newsletter-bound", "true");

      var status = form.querySelector("[data-newsletter-status]");
      if (!status) {
        var note = form.nextElementSibling;
        if (note && note.hasAttribute("data-newsletter-status")) {
          status = note;
        } else {
          status = document.createElement("p");
          status.className = "text-xs mt-2 font-mono text-slate-500 dark:text-slate-400";
          form.appendChild(status);
        }
      }

      var input = form.querySelector("input[type='email']");
      var submitBtn = form.querySelector("button[type='submit']");
      var originalBtnText = submitBtn ? submitBtn.innerText : "Subscribe";

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (!input || !input.value.trim()) return;

        var emailValue = input.value.trim().toLowerCase();
        status.innerHTML = '<span class="text-slate-600 dark:text-slate-400"><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Subscribing...</span>';
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerText = "Subscribing...";
        }

        fetch(config.url + "/rest/v1/newsletter_subscribers", {
          method: "POST",
          headers: {
            "apikey": config.anonKey,
            "Authorization": "Bearer " + config.anonKey,
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          },
          body: JSON.stringify({ email: emailValue })
        })
        .then(function (res) {
          return res.json().then(function (data) {
            return { status: res.status, ok: res.ok, data: data };
          }).catch(function () {
            return { status: res.status, ok: res.ok, data: null };
          });
        })
        .then(function (result) {
          if (submitBtn) submitBtn.disabled = false;

          if (result.ok || result.status === 201) {
            status.innerHTML = '<span class="text-emerald-600 dark:text-emerald-400 font-semibold"><i class="fa-solid fa-circle-check mr-1.5"></i>Thank you for subscribing! Welcome aboard.</span>';
            input.value = "";
            if (submitBtn) {
              submitBtn.innerText = "Subscribed ✓";
              setTimeout(function () {
                submitBtn.innerText = originalBtnText;
              }, 4000);
            }
          } else if (result.status === 409 || (result.data && result.data.code === "23505")) {
            status.innerHTML = '<span class="text-sky-600 dark:text-sky-400 font-semibold"><i class="fa-solid fa-circle-info mr-1.5"></i>You are already subscribed! Thank you.</span>';
            if (submitBtn) submitBtn.innerText = originalBtnText;
          } else {
            status.innerHTML = '<span class="text-red-500 font-semibold"><i class="fa-solid fa-circle-exclamation mr-1.5"></i>Subscription failed. Please try again.</span>';
            if (submitBtn) submitBtn.innerText = originalBtnText;
          }
        })
        .catch(function (err) {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerText = originalBtnText;
          }
          status.innerHTML = '<span class="text-red-500 font-semibold"><i class="fa-solid fa-circle-exclamation mr-1.5"></i>Network error. Please try again later.</span>';
        });
      });
    });
  }

  /* ── Dynamic Database Telemetry Stats (Grounded in Real Data) ── */
  function initTelemetryStats() {
    var statElem = document.querySelector("[data-stat-feedback]");
    var posElem = document.querySelector("[data-stat-positive]");
    var commentsElem = document.querySelector("[data-stat-comments]");
    if (!statElem && !commentsElem) return;

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var headers = {
      "apikey": config.anonKey,
      "Authorization": "Bearer " + config.anonKey
    };

    // 1. Fetch total real reactions from Supabase database
    fetch(config.url + "/rest/v1/post_reactions?select=helpful_count,insightful_count,awesome_count,brewtiful_count", {
      headers: headers
    })
      .then(function (res) { return res.ok ? res.json() : []; })
      .then(function (data) {
        if (Array.isArray(data) && data.length > 0) {
          var total = 0;
          data.forEach(function (row) {
            total += (parseInt(row.helpful_count) || 0) +
                     (parseInt(row.insightful_count) || 0) +
                     (parseInt(row.awesome_count) || 0) +
                     (parseInt(row.brewtiful_count) || 0);
          });
          if (statElem) statElem.textContent = total + (total === 1 ? " VOTE" : " VOTES");
          if (posElem) posElem.textContent = total > 0 ? "● LIVE FEEDBACK" : "● NO VOTES YET";
        } else {
          if (statElem) statElem.textContent = "0 VOTES";
          if (posElem) posElem.textContent = "● LIVE FEEDBACK";
        }
      })
      .catch(function () {
        if (statElem) statElem.textContent = "0 VOTES";
        if (posElem) posElem.textContent = "● LIVE FEEDBACK";
      });

    // 2. Fetch total real comments from Supabase database
    fetch(config.url + "/rest/v1/post_comments?select=id", {
      headers: Object.assign({}, headers, { "Range-Unit": "items", "Range": "0-0", "Prefer": "count=exact" })
    })
      .then(function (res) {
        var contentRange = res.headers.get("content-range") || "";
        var totalMatch = contentRange.match(/\/(\d+)/);
        if (totalMatch && totalMatch[1]) {
          return parseInt(totalMatch[1], 10);
        }
        return res.ok ? res.json().then(function(d) { return Array.isArray(d) ? d.length : 0; }) : 0;
      })
      .then(function (count) {
        var c = typeof count === "number" ? count : 0;
        if (commentsElem) commentsElem.textContent = c + (c === 1 ? " COMMENT" : " COMMENTS");
      })
      .catch(function () {
        if (commentsElem && commentsElem.textContent === "ACTIVE") {
          // Keep clean SSR fallback
        }
      });
  }


  /* ── 13. Brand Tagline Terminal Typewriter (Cloud -> DevOps -> Security -> Unified) ── */
  function initTaglineTypewriter() {
    var el = document.querySelector("[data-typewriter-tagline]");
    if (!el) return;

    function getSequence() {
      var isMobile = window.innerWidth < 640;
      if (isMobile) {
        return [
          { text: "Cloud", hold: 1200 },
          { text: "DevOps", hold: 1200 },
          { text: "Security", hold: 1200 },
          { text: "AI", hold: 1200 }
        ];
      }
      return [
        { text: "Cloud", hold: 1100 },
        { text: "DevOps", hold: 1100 },
        { text: "Security", hold: 1100 },
        { text: "AI", hold: 1100 },
        { text: "Cloud · DevOps · Security · AI", hold: 10000 }
      ];
    }

    var sequence = getSequence();
    var seqIndex = 0;
    var displayed = el.textContent.trim();
    var typingSpeed = 75;
    var deletingSpeed = 40;

    window.addEventListener("resize", function () {
      sequence = getSequence();
      if (seqIndex >= sequence.length) seqIndex = 0;
    });

    function typeForward(targetText, onComplete) {
      if (displayed.length < targetText.length) {
        displayed = targetText.slice(0, displayed.length + 1);
        el.textContent = displayed;
        setTimeout(function () {
          typeForward(targetText, onComplete);
        }, typingSpeed);
      } else {
        onComplete();
      }
    }

    function backspace(onComplete) {
      if (displayed.length > 0) {
        displayed = displayed.slice(0, -1);
        el.textContent = displayed;
        setTimeout(function () {
          backspace(onComplete);
        }, deletingSpeed);
      } else {
        setTimeout(onComplete, 300);
      }
    }

    function runStep() {
      sequence = getSequence();
      var item = sequence[seqIndex % sequence.length];
      typeForward(item.text, function () {
        setTimeout(function () {
          backspace(function () {
            seqIndex = (seqIndex + 1) % sequence.length;
            runStep();
          });
        }, item.hold);
      });
    }

    // Allow initial SSR text to be read for 1.8s, then begin cycle
    setTimeout(function () {
      backspace(function () {
        seqIndex = 0;
        runStep();
      });
    }, 1800);
  }

  /* ── Init ── */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  /* ── 14. Homepage In-Place Article Expansion (ByteDepth Seamless Loader) ── */
  function initLoadMoreArticles() {
    var btn = document.getElementById("btn-load-more-articles");
    var container = document.getElementById("view-all-articles-container");
    if (!btn || !container) return;

    btn.addEventListener("click", function (e) {
      e.preventDefault();
      var textSpan = btn.querySelector(".btn-text");
      var loadingSpan = btn.querySelector(".btn-loading");

      // Enter loading state
      if (textSpan) textSpan.classList.add("hidden");
      if (loadingSpan) loadingSpan.classList.remove("hidden");
      btn.classList.add("opacity-90", "cursor-wait");

      // Smooth simulated loading effect matching Figma interactive prototype
      setTimeout(function () {
        var extraCards = document.querySelectorAll("[data-extra-article='true']");
        var totalLoaded = extraCards.length;

        extraCards.forEach(function (card, index) {
          card.style.display = "flex";
          // Staggered reveal for smooth entrance
          setTimeout(function () {
            card.classList.remove("opacity-0", "translate-y-4");
            card.classList.add("opacity-100", "translate-y-0");
          }, 30 + index * 60);
        });
        window.dispatchEvent(new CustomEvent("gcloudcafe:feed-updated"));

        // After all cards animate in, show friendly completion indicator
        setTimeout(function () {
          btn.innerHTML = '<span class="inline-flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold"><span class="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>All ' + (9 + totalLoaded) + ' articles loaded</span>';
          btn.classList.remove("cursor-wait", "hover:border-slate-400", "dark:hover:border-slate-600", "hover:bg-slate-50", "dark:hover:bg-slate-800/80");
          btn.classList.add("border-emerald-500/30", "bg-emerald-500/10", "pointer-events-none");

          // Gently fade out the button after a couple seconds
          setTimeout(function () {
            container.style.transition = "opacity 0.6s ease, transform 0.6s ease, height 0.6s ease, margin 0.6s ease";
            container.style.opacity = "0";
            container.style.transform = "scale(0.96)";
            setTimeout(function () {
              container.style.display = "none";
            }, 600);
          }, 2200);
        }, totalLoaded * 60 + 200);
      }, 350);
    });
  }

  /* ── 15. Homepage In-Place Category Filtering ── */
  function initHomepageCategoryFilters() {
    var filterContainer = document.getElementById("homepage-category-filters");
    if (!filterContainer) return;

    var filterLinks = filterContainer.querySelectorAll("[data-category-filter]");
    var feedContainer = document.getElementById("homepage-articles-feed");
    var emptyState = document.getElementById("articles-filter-empty");
    var countEl = document.getElementById("articles-feed-count");
    var loadMoreContainer = document.getElementById("view-all-articles-container");
    var resetBtn = document.getElementById("btn-filter-reset-all");

    if (!filterLinks.length || !feedContainer) return;

    var allCards = feedContainer.querySelectorAll("[data-article-card='true']");
    var initialTotalCount = allCards.length;

    function applyFilter(categorySlug) {
      var normSlug = (categorySlug || "all").toLowerCase().trim();
      var matchCount = 0;

      // 1. Update active tab UI inside segmented control
      filterLinks.forEach(function (link) {
        var linkCat = (link.getAttribute("data-category-filter") || "").toLowerCase().trim();
        var isActive = linkCat === normSlug;

        link.setAttribute("aria-selected", isActive ? "true" : "false");
        if (isActive) {
          link.classList.add("is-active", "category-tab-active");
        } else {
          link.classList.remove("is-active", "category-tab-active");
        }
      });

      // 2. Filter cards
      allCards.forEach(function (card) {
        var cardCats = (card.getAttribute("data-categories") || "").toLowerCase();
        var isExtra = card.getAttribute("data-extra-article") === "true";

        if (normSlug === "all") {
          // If 'all', reveal cards up to index 9, extra cards stay hidden unless expanded
          if (!isExtra) {
            card.style.display = "";
            card.classList.remove("opacity-0", "translate-y-4");
            card.classList.add("opacity-100", "translate-y-0");
            matchCount++;
          } else {
            // Keep hidden or shown depending on if load more was clicked
            if (loadMoreContainer && loadMoreContainer.style.display === "none") {
              card.style.display = "";
              card.classList.remove("opacity-0", "translate-y-4");
              card.classList.add("opacity-100", "translate-y-0");
              matchCount++;
            } else {
              card.style.display = "none";
              card.classList.add("opacity-0", "translate-y-4");
            }
          }
        } else {
          // Check if card category matches
          var matches = cardCats.indexOf(normSlug) !== -1;
          if (matches) {
            card.style.display = "";
            card.classList.remove("opacity-0", "translate-y-4");
            card.classList.add("opacity-100", "translate-y-0");
            matchCount++;
          } else {
            card.style.display = "none";
          }
        }
      });

      // 3. Update count label
      if (countEl) {
        if (normSlug === "all") {
          countEl.textContent = initialTotalCount + " engineering guides & blueprints";
        } else {
          var displayCat = normSlug.replace(/-/g, " ");
          displayCat = displayCat.charAt(0).toUpperCase() + displayCat.slice(1);
          countEl.textContent = matchCount + " engineering guide" + (matchCount === 1 ? "" : "s") + " in " + displayCat;
        }
      }

      // 4. Handle Load More button visibility
      if (loadMoreContainer) {
        if (normSlug === "all") {
          loadMoreContainer.style.display = "";
        } else {
          loadMoreContainer.style.display = "none";
        }
      }

      // 5. Handle empty state
      if (emptyState) {
        if (matchCount === 0) {
          emptyState.classList.remove("hidden");
        } else {
          emptyState.classList.add("hidden");
        }
      }

      window.dispatchEvent(new CustomEvent("gcloudcafe:feed-updated"));
    }

    // Attach click listeners to filter links
    filterLinks.forEach(function (link) {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        var cat = link.getAttribute("data-category-filter") || "all";
        applyFilter(cat);
      });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", function (e) {
        e.preventDefault();
        applyFilter("all");
      });
    }
  }

  function init() {
    initCloudDecisionCalculators();
    initHeaderScroll();
    initReadingProgress();
    initCopyCode();
    initScrollToTop();
    initActiveTocTracking();
    initCommandPalette();
    initPostEngagement();
    initCommentsSystem();
    initNewsletterSignup();
    initTelemetryStats();
    initCloudPulseSystem();
    initPulseTicker();
    initTaglineTypewriter();
    initLoadMoreArticles();
    initHomepageCategoryFilters();
  }

  /* ── 9. Cloud Pulse Micro-News & Upvote System ── */
  function getAccurateProviderAttribution(tags, linkUrl, title) {
    var tagsArr = Array.isArray(tags) ? tags : (typeof tags === "string" ? tags.split(",") : []);
    var combined = (tagsArr.join(" ") + " " + (linkUrl || "") + " " + (title || "")).toLowerCase();
    
    if (combined.includes("openshift") || combined.includes("redhat") || combined.includes("red hat")) {
      return "Red Hat / OpenShift";
    }
    if (combined.includes("google") || combined.includes("gcp") || combined.includes("googlecloud") || combined.includes("vertex")) {
      return "Google Cloud";
    }
    if (combined.includes("aws") || combined.includes("amazon") || combined.includes("bedrock") || combined.includes("s3")) {
      return "Amazon Web Services (AWS)";
    }
    if (combined.includes("azure") || combined.includes("microsoft")) {
      return "Microsoft Azure";
    }
    if (combined.includes("kubernetes") || combined.includes("k8s") || combined.includes("cncf")) {
      return "CNCF / Kubernetes";
    }
    if (tagsArr.length > 0) {
      return tagsArr[0].replace(/^#/, "").trim().replace(/([a-z])([A-Z])/g, "$1 $2");
    }
    return "Official Vendor Release";
  }

  function formatPulseLinkedInPost(title, content, tags, linkUrl) {
    var tagsArr = Array.isArray(tags) ? tags : (typeof tags === "string" ? tags.split(",") : []);
    var cleanTags = tagsArr.map(function (t) {
      var tr = t.trim();
      return tr.startsWith("#") ? tr : "#" + tr;
    }).filter(function (t) { return t.length > 1; });

    var defaultTags = ["#CloudNews", "#DevOps", "#GCloudCafe"];
    var uniqueTags = Array.from(new Set(cleanTags.concat(defaultTags)));
    var hashtagsText = uniqueTags.join(" ");

    var cleanContent = (content || "")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;[^&]+&gt;/g, "")
      .trim();

    var formattedBody = cleanContent;
    if (cleanContent.includes("🎯") && cleanContent.includes("💡")) {
      formattedBody = cleanContent;
    } else if (cleanContent.toLowerCase().includes("why it matters:")) {
      var parts = cleanContent.split(/Why it matters:\s*/i);
      var tldrPart = parts[0].replace(/🎯\s*(?:What Changed:)?/i, "").trim();
      var impactPart = (parts[1] || "").trim();
      formattedBody = "🎯 What Changed:\n" + tldrPart + "\n\n💡 Why It Matters:\n" + impactPart;
    } else if (cleanContent.includes(". ") && cleanContent.length > 50) {
      var firstDot = cleanContent.indexOf(". ");
      var sentence1 = cleanContent.substring(0, firstDot + 1).trim();
      var sentence2 = cleanContent.substring(firstDot + 2).trim();
      formattedBody = "🎯 What Changed:\n" + sentence1 + "\n\n💡 Why It Matters:\n" + sentence2;
    }

    var sourceLabel = getAccurateProviderAttribution(cleanTags, linkUrl, title);
    var pulseTargetUrl = (typeof window !== "undefined" && window.location ? window.location.origin : "https://gcloudcafe.com") + "/pulse/";

    return "☕ GCloud Cafe | Cloud Pulse (Independent Engineering Analysis)\n\n"
      + "📌 " + (title || "[Headline]") + "\n\n"
      + formattedBody + "\n\n"
      + "📖 Source: " + sourceLabel + (linkUrl ? "\n🔗 " + linkUrl : "") + "\n\n"
      + hashtagsText + "\n\n"
      + "—\n"
      + "💡 Daily Cloud & DevOps Engineering Insights 👇\n"
      + "🌐 " + pulseTargetUrl;
  }

  /* ── Shared Cloud Pulse Sorting & Synchronization Helper ── */
  function isManualApprovedPulse(p) {
    if (!p) return false;
    var reason = (p.eligibility_reason || "").toLowerCase();
    return !reason.includes("auto-published");
  }

  function getPulseImpactScore(p) {
    if (!p) return 0;
    var score = typeof p.score === "number" ? p.score : ((p.upvotes || 0) - (p.downvotes || 0));
    var total = score * 10;
    if (isManualApprovedPulse(p)) {
      total += 20;
    }

    var title = (p.title || "").toLowerCase();
    var content = (p.content || "").toLowerCase();
    var corpus = title + " " + content;

    // Cost & Efficiency Breakthroughs (+15 points)
    if (/slash costs|cut cloud costs|triple pod density|cost savings|density/i.test(corpus)) {
      total += 15;
    }
    // Critical Architecture & Migration Shifts (+12 points)
    if (/cgroup v2|critical migration|mandates|zero-trust|hardens storage|node swap|\bga\b|general availability/i.test(corpus)) {
      total += 12;
    }
    // Frontier Technologies: AI, Hybrid Search, Iceberg, Lakehouse (+10 points)
    if (/alloydb|hybrid search|apache iceberg|iceberg|genai|\bai\b|\bllm\b|modernize/i.test(corpus)) {
      total += 10;
    }
    // Security & Compliance (+8 points)
    if (/acme|privatelink|post-quantum|certificate manager|mtls|secrets manager/i.test(corpus)) {
      total += 8;
    }
    // Routine administrative demotion (-15 points)
    if (/govcloud|direct read configuration|capacity reservations/i.test(title)) {
      total -= 15;
    }

    // Time-decay so older curated posts naturally yield to fresh cloud updates
    var timestamp = new Date(p.created_at || p.updated_at || 0).getTime();
    if (timestamp > 0 && !isNaN(timestamp)) {
      var ageDays = Math.max(0, (Date.now() - timestamp) / (1000 * 60 * 60 * 24));
      if (ageDays <= 3) {
        total += 25;
      } else if (ageDays <= 7) {
        total += 12;
      } else {
        total -= Math.min(90, Math.floor((ageDays - 7) * 3));
      }
    }

    return total;
  }

  function sortCohortByScore(list) {
    return (list || []).slice().sort(function(a, b) {
      var weightA = getPulseImpactScore(a);
      var weightB = getPulseImpactScore(b);
      if (weightB !== weightA) return weightB - weightA;

      var dateA = new Date(a.created_at || a.updated_at || 0).getTime();
      var dateB = new Date(b.created_at || b.updated_at || 0).getTime();
      return dateB - dateA;
    });
  }

  function initCloudPulseSystem() {
    var feedContainer = document.querySelector("[data-cloud-pulse-feed]");
    if (!feedContainer) return;

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var supabase = null;
    if (window.supabase && typeof window.supabase.createClient === "function") {
      supabase = window.supabase.createClient(config.url, config.anonKey);
    }

    var allLoadedPulses = [];
    function getFilterEngine() {
      return (typeof window !== "undefined" && window.gcloudcafePulseFilter) || (typeof pulseFilterEngine !== "undefined" ? pulseFilterEngine : null);
    }

    var filterState = (function() {
      var engine = getFilterEngine();
      return engine ? engine.parseUrlState() : {
        provider: "all",
        domain: "all",
        searchQuery: "",
        sortBy: "recent"
      };
    })();

    function applyViewTransition(updateFn) {
      if (typeof document !== "undefined" && document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        document.startViewTransition(updateFn);
      } else {
        updateFn();
      }
    }

    function syncUrlQuery() {
      var engine = getFilterEngine();
      if (typeof window === "undefined" || !window.history || !engine) return;
      var qs = engine.buildQueryString(filterState);
      var newUrl = window.location.pathname + qs;
      window.history.replaceState(null, "", newUrl);
    }

    function updateResultCounter(count) {
      var counterEl = document.getElementById("pulse-result-count");
      if (counterEl) {
        var total = allLoadedPulses.length;
        if (count === total) {
          counterEl.textContent = total > 0 ? "Showing " + total + " updates" : "Showing all updates";
        } else {
          counterEl.textContent = "Showing " + count + " of " + total + " updates";
        }
      }
    }

    function filterAndRenderPulses() {
      var engine = getFilterEngine();
      var filtered = engine 
        ? engine.filterPulses(allLoadedPulses, filterState)
        : allLoadedPulses;

      applyViewTransition(function() {
        updateResultCounter(filtered.length);
        renderPulses(filtered);
      });
    }

    function updatePulseChipUI(chip, isActive) {
      if (!chip) return;
      if (isActive) {
        chip.classList.add("is-active");
      } else {
        chip.classList.remove("is-active");
      }
    }

    function updateSortButtonsUI() {
      var sortBtns = document.querySelectorAll("[data-pulse-sort]");
      var activeClasses = ["bg-white", "dark:bg-slate-700", "text-slate-900", "dark:text-white", "shadow-2xs", "font-bold"];
      var inactiveClasses = ["text-slate-500", "dark:text-slate-400", "hover:text-slate-900", "dark:hover:text-white"];
      sortBtns.forEach(function(btn) {
        var val = btn.getAttribute("data-pulse-sort");
        var isActive = (val === filterState.sortBy);
        if (isActive) {
          inactiveClasses.forEach(function(cls) { btn.classList.remove(cls); });
          activeClasses.forEach(function(cls) { btn.classList.add(cls); });
        } else {
          activeClasses.forEach(function(cls) { btn.classList.remove(cls); });
          inactiveClasses.forEach(function(cls) { btn.classList.add(cls); });
        }
      });
    }

    function setupProviderChips() {
      var chips = document.querySelectorAll("[data-pulse-provider]");
      chips.forEach(function(chip) {
        var val = chip.getAttribute("data-pulse-provider") || "all";
        updatePulseChipUI(chip, val === filterState.provider);
        chip.addEventListener("click", function(e) {
          e.preventDefault();
          filterState.provider = val;
          chips.forEach(function(c) {
            updatePulseChipUI(c, c.getAttribute("data-pulse-provider") === val);
          });
          syncUrlQuery();
          filterAndRenderPulses();
        });
      });
    }

    function setupDomainChips() {
      var chips = document.querySelectorAll("[data-pulse-domain]");
      chips.forEach(function(chip) {
        var val = chip.getAttribute("data-pulse-domain") || "all";
        updatePulseChipUI(chip, val === filterState.domain);
        chip.addEventListener("click", function(e) {
          e.preventDefault();
          filterState.domain = val;
          chips.forEach(function(c) {
            updatePulseChipUI(c, c.getAttribute("data-pulse-domain") === val);
          });
          syncUrlQuery();
          filterAndRenderPulses();
        });
      });
    }

    function setupSortButtons() {
      updateSortButtonsUI();
      var sortBtns = document.querySelectorAll("[data-pulse-sort]");
      sortBtns.forEach(function(btn) {
        btn.addEventListener("click", function(e) {
          e.preventDefault();
          var sortVal = btn.getAttribute("data-pulse-sort") || "recent";
          filterState.sortBy = sortVal;
          updateSortButtonsUI();
          syncUrlQuery();
          filterAndRenderPulses();
        });
      });
    }

    function setupSidebarTopics() {
      var pills = document.querySelectorAll(".pulse-topic-pill, [data-pulse-filter]");
      pills.forEach(function(pill) {
        pill.addEventListener("click", function(e) {
          e.preventDefault();
          var rawVal = pill.getAttribute("data-pulse-filter") || pill.getAttribute("data-pulse-provider") || pill.getAttribute("data-pulse-domain") || "";
          var val = rawVal.toLowerCase().trim();
          if (!val || val === "all") return;

          if (["gcp", "aws", "azure", "openshift"].includes(val)) {
            filterState.provider = val;
            var providerChips = document.querySelectorAll("[data-pulse-provider]");
            providerChips.forEach(function(c) {
              updatePulseChipUI(c, (c.getAttribute("data-pulse-provider") || "").toLowerCase() === val);
            });
          } else {
            filterState.domain = val;
            var domainChips = document.querySelectorAll("[data-pulse-domain]");
            domainChips.forEach(function(c) {
              updatePulseChipUI(c, (c.getAttribute("data-pulse-domain") || "").toLowerCase() === val);
            });
          }

          syncUrlQuery();
          filterAndRenderPulses();

          var targetSection = document.getElementById("cloud-pulse-section") || feedContainer;
          if (targetSection && targetSection.scrollIntoView) {
            targetSection.scrollIntoView({ behavior: "smooth" });
          }
        });
      });
    }

    function setupResetButton() {
      var resetBtns = document.querySelectorAll("#pulse-reset-filters-btn");
      resetBtns.forEach(function(btn) {
        btn.addEventListener("click", function(e) {
          e.preventDefault();
          filterState.provider = "all";
          filterState.domain = "all";
          filterState.searchQuery = "";
          filterState.sortBy = "trending";

          var searchInput = document.getElementById("pulse-search-input");
          if (searchInput) searchInput.value = "";
          var clearBtn = document.getElementById("pulse-search-clear");
          if (clearBtn) clearBtn.classList.add("hidden");

          var providerChips = document.querySelectorAll("[data-pulse-provider]");
          providerChips.forEach(function(c) {
            updatePulseChipUI(c, c.getAttribute("data-pulse-provider") === "all");
          });

          var domainChips = document.querySelectorAll("[data-pulse-domain]");
          domainChips.forEach(function(c) {
            updatePulseChipUI(c, c.getAttribute("data-pulse-domain") === "all");
          });

          updateSortButtonsUI();
          syncUrlQuery();
          filterAndRenderPulses();
        });
      });
    }

    function setupPulseSearch() {
      var searchInput = document.getElementById("pulse-search-input");
      var clearBtn = document.getElementById("pulse-search-clear");
      if (!searchInput) return;

      if (filterState.searchQuery) {
        searchInput.value = filterState.searchQuery;
        if (clearBtn) clearBtn.classList.remove("hidden");
      }

      var debounceTimer = null;
      searchInput.addEventListener("input", function() {
        filterState.searchQuery = searchInput.value || "";
        if (clearBtn) {
          if (filterState.searchQuery.trim().length > 0) {
            clearBtn.classList.remove("hidden");
          } else {
            clearBtn.classList.add("hidden");
          }
        }
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function() {
          syncUrlQuery();
          filterAndRenderPulses();
        }, 80);
      });

      if (clearBtn) {
        clearBtn.addEventListener("click", function() {
          searchInput.value = "";
          filterState.searchQuery = "";
          clearBtn.classList.add("hidden");
          searchInput.focus();
          syncUrlQuery();
          filterAndRenderPulses();
        });
      }

      // Keyboard shortcut: Ctrl+/ or Cmd+/ or '/'
      document.addEventListener("keydown", function(e) {
        if ((e.ctrlKey || e.metaKey) && e.key === "/") {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
        } else if (e.key === "/" && document.activeElement !== searchInput && !["INPUT", "TEXTAREA", "SELECT"].includes((document.activeElement || {}).tagName)) {
          e.preventDefault();
          searchInput.focus();
          searchInput.select();
        }
      });
    }

    function fallbackPulseCopy(text, cb) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        if (cb) cb();
      } catch (err) {
        console.error("Clipboard copy failed", err);
      }
      document.body.removeChild(ta);
    }

    function copyPulseSlackMarkdown(text, btnEl) {
      function showSuccess() {
        if (!btnEl) return;
        var origHtml = btnEl.innerHTML;
        btnEl.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i> <span>Copied to Clipboard!</span>';
        setTimeout(function() {
          btnEl.innerHTML = origHtml;
        }, 2200);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(showSuccess).catch(function() {
          fallbackPulseCopy(text, showSuccess);
        });
      } else {
        fallbackPulseCopy(text, showSuccess);
      }
    }

    function openPulseFocusModal(pulse, rankBadge) {
      var modal = document.getElementById("pulse-focus-modal");
      if (!modal) return;

      var badgesContainer = document.getElementById("pulse-focus-badges");
      var titleEl = document.getElementById("pulse-focus-title");
      var contentEl = document.getElementById("pulse-focus-content");
      var tagsContainer = document.getElementById("pulse-focus-tags");
      var sourceLinkEl = document.getElementById("pulse-focus-sourcelink");
      var copySlackBtn = document.getElementById("pulse-focus-copy-slack");
      var shareLinkedinLink = document.getElementById("pulse-focus-share-linkedin");

      if (badgesContainer) {
        var dateHtml = '<span class="font-mono text-xs text-slate-500 dark:text-slate-400">' + formatDate(pulse.created_at) + '</span>';
        badgesContainer.innerHTML = (rankBadge || "") + dateHtml;
      }

      if (titleEl) {
        titleEl.textContent = pulse.title || "";
      }

      var cleanContent = (pulse.content || "")
        .replace(/<[^>]+>/g, "")
        .replace(/&lt;[^&]+&gt;/g, "")
        .trim();

      if (contentEl) {
        contentEl.innerHTML = formatPulseContentToHtml(cleanContent);
      }

      if (tagsContainer) {
        var tagsHtml = "";
        if (Array.isArray(pulse.tags)) {
          pulse.tags.forEach(function(tag) {
            tagsHtml += '<span class="font-mono text-[10px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-2 py-0.5 rounded">' + escapeHtml(tag) + '</span> ';
          });
        }
        tagsContainer.innerHTML = tagsHtml;
      }

      if (sourceLinkEl) {
        if (pulse.link_url) {
          sourceLinkEl.innerHTML = '<a href="' + escapeHtml(pulse.link_url) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline"><i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i> Vendor Docs / Advisory</a>';
        } else {
          sourceLinkEl.innerHTML = "";
        }
      }

      var whatChangedMatch = cleanContent.match(/(?:🎯\s*(?:\*\*)?What Changed(?:\*\*)?:?)([\s\S]*?)(?:💡|$)/i);
      var impactMatch = cleanContent.match(/(?:💡\s*(?:\*\*)?(?:Why It Matters|Engineering Impact|Impact)(?:\*\*)?:?)([\s\S]+)$/i);
      var whatChanged = whatChangedMatch ? whatChangedMatch[1].trim() : cleanContent;
      var impact = impactMatch ? impactMatch[1].trim() : "";

      var slackText = "*⚡ Cloud Pulse: " + (pulse.title || "") + "*\n\n" +
        (whatChanged ? "*🎯 What Changed:*\n" + whatChanged + "\n\n" : "") +
        (impact ? "*💡 Why It Matters:*\n" + impact + "\n\n" : "") +
        (pulse.link_url ? "🔗 *Source:* " + pulse.link_url + "\n" : "") +
        (Array.isArray(pulse.tags) ? "🏷️ " + pulse.tags.join(" ") : "");

      if (copySlackBtn) {
        copySlackBtn.onclick = function() {
          copyPulseSlackMarkdown(slackText, copySlackBtn);
        };
      }

      if (shareLinkedinLink) {
        var liText = formatPulseLinkedInPost(pulse.title, cleanContent, pulse.tags, pulse.link_url);
        shareLinkedinLink.href = "https://www.linkedin.com/feed/?shareActive=true&text=" + encodeURIComponent(liText);
      }

      modal.classList.remove("hidden");
      document.body.style.overflow = "hidden";
    }

    function closePulseFocusModal() {
      var modal = document.getElementById("pulse-focus-modal");
      if (!modal) return;
      modal.classList.add("hidden");
      document.body.style.overflow = "";
    }

    function setupPulseFocusModal() {
      var modal = document.getElementById("pulse-focus-modal");
      if (!modal) return;

      var closeBtn = document.getElementById("pulse-focus-close");
      if (closeBtn) {
        closeBtn.addEventListener("click", closePulseFocusModal);
      }

      modal.addEventListener("click", function(e) {
        if (e.target === modal) {
          closePulseFocusModal();
        }
      });

      document.addEventListener("keydown", function(e) {
        if (e.key === "Escape" && !modal.classList.contains("hidden")) {
          closePulseFocusModal();
        }
      });
    }

    function deduplicateClientPulses(list) {
      if (!Array.isArray(list)) return [];
      var seenUrls = Object.create(null);
      var seenTitles = Object.create(null);
      return list.filter(function (item) {
        if (!item) return false;
        var rawUrl = (item.link_url || item.url || item.source_url || "").trim();
        var urlKey = rawUrl ? rawUrl.split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase() : "";
        var titleKey = (item.title || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
        if ((urlKey && seenUrls[urlKey]) || (titleKey && seenTitles[titleKey])) {
          return false;
        }
        if (urlKey) seenUrls[urlKey] = true;
        if (titleKey) seenTitles[titleKey] = true;
        return true;
      });
    }

    function fetchPulses() {
      setupProviderChips();
      setupDomainChips();
      setupSortButtons();
      setupPulseSearch();
      setupSidebarTopics();
      setupResetButton();
      setupPulseFocusModal();

      var queryUrl = config.url + "/rest/v1/cloud_pulses?status=eq.approved&order=created_at.desc&limit=50";
      
      fetch(queryUrl, {
        headers: {
          "apikey": config.anonKey,
          "Authorization": "Bearer " + config.anonKey
        }
      })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (Array.isArray(data) && data.length > 0) {
          allLoadedPulses = deduplicateClientPulses(data);
          filterAndRenderPulses();
        } else if (supabase) {
          supabase.from("cloud_pulses").select("*").eq("status", "approved").order("created_at", { ascending: false }).limit(50).then(function(sRes) {
            if (sRes && Array.isArray(sRes.data) && sRes.data.length > 0) {
              allLoadedPulses = deduplicateClientPulses(sRes.data);
              filterAndRenderPulses();
            } else {
              renderPulses([]);
            }
          }).catch(function() {
            renderPulses([]);
          });
        } else {
          renderPulses([]);
        }
      })
      .catch(function (err) {
        console.error("Cloud Pulse fetch error:", err);
        if (supabase) {
          supabase.from("cloud_pulses").select("*").eq("status", "approved").order("created_at", { ascending: false }).limit(50).then(function(sRes) {
            if (sRes && sRes.data && sRes.data.length > 0) {
              allLoadedPulses = deduplicateClientPulses(sRes.data);
              filterAndRenderPulses();
            } else {
              renderPulses([]);
            }
          }).catch(function() {
            renderPulses([]);
          });
        } else {
          renderPulses([]);
        }
      });
    }

    function formatPulseContentToHtml(rawText) {
      var text = (rawText || "").trim();
      if (!text) return "";
      
      var whatChanged = "";
      var impact = "";
      
      var impactMatch = text.match(/(?:💡\s*(?:\*\*)?(?:Why It Matters|Engineering Impact|Impact)(?:\*\*)?:?)([\s\S]+)$/i);
      if (impactMatch) {
        impact = impactMatch[1].trim();
        var beforeImpact = text.substring(0, impactMatch.index).trim();
        var whatChangedMatch = beforeImpact.match(/(?:🎯\s*(?:\*\*)?What Changed(?:\*\*)?:?)([\s\S]+)$/i);
        if (whatChangedMatch) {
          whatChanged = whatChangedMatch[1].trim();
        } else {
          whatChanged = beforeImpact.replace(/^🎯\s*/, "").trim();
        }
      } else {
        var whatChangedMatch = text.match(/(?:🎯\s*(?:\*\*)?What Changed(?:\*\*)?:?)([\s\S]+)$/i);
        if (whatChangedMatch) {
          whatChanged = whatChangedMatch[1].trim();
        } else {
          whatChanged = text;
        }
      }

      var out = '<div class="space-y-2.5 my-2">';
      if (whatChanged) {
        out += '<div class="p-3.5 rounded-r-xl rounded-l-xs bg-emerald-50/70 dark:bg-emerald-950/20 border-l-[3px] border-l-emerald-500 border-t border-r border-b border-emerald-200/60 dark:border-emerald-900/40 shadow-2xs">' +
                 '<div class="flex items-center gap-1.5 mb-1.5">' +
                   '<span class="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded font-mono text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">' +
                     '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>' +
                     '<span>What Changed</span>' +
                   '</span>' +
                 '</div>' +
                 '<p class="text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 leading-relaxed font-normal mb-0">' +
                   escapeHtml(whatChanged) +
                 '</p>' +
               '</div>';
      }
      if (impact) {
        out += '<div class="p-3.5 rounded-r-xl rounded-l-xs bg-amber-50/70 dark:bg-amber-950/20 border-l-[3px] border-l-amber-500 border-t border-r border-b border-amber-200/60 dark:border-amber-900/40 shadow-2xs">' +
                 '<div class="flex items-center gap-1.5 mb-1.5">' +
                   '<span class="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded font-mono text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-300">' +
                     '<i class="fa-solid fa-bolt text-[10px] text-amber-500"></i>' +
                     '<span>Why It Matters</span>' +
                   '</span>' +
                 '</div>' +
                 '<p class="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed font-normal mb-0">' +
                   escapeHtml(impact) +
                 '</p>' +
               '</div>';
      }
      if (!whatChanged && !impact) {
        out += '<div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 font-normal leading-relaxed">' +
                 escapeHtml(text) +
               '</div>';
      }
      out += '</div>';
      return out;
    }

    function renderPulses(pulses) {
      var emptyStateEl = document.getElementById("pulse-empty-state");

      if (!pulses || pulses.length === 0) {
        if (emptyStateEl) {
          emptyStateEl.classList.remove("hidden");
          emptyStateEl.classList.add("flex");
        }
        feedContainer.innerHTML = '<div class="col-span-full text-center py-12 px-6 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 shadow-xs' + (emptyStateEl ? ' hidden' : '') + '">' +
          '<div class="w-12 h-12 mx-auto mb-3 rounded-full bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">' +
            '<i class="fa-solid fa-magnifying-glass text-base"></i>' +
          '</div>' +
          '<h3 class="text-sm font-bold text-slate-900 dark:text-white mb-1">No pulse updates found</h3>' +
          '<p class="text-xs text-slate-500 dark:text-slate-400 mb-4 max-w-sm mx-auto">Try clearing your search query or selecting "All Updates" to view the latest cloud intelligence.</p>' +
          '<button id="pulse-reset-filters-btn" type="button" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-sky-600 hover:bg-sky-700 text-white cursor-pointer transition-all border-0 shadow-xs">' +
            '<i class="fa-solid fa-rotate-left text-[10px]"></i> Reset Filters' +
          '</button>' +
        '</div>';

        setupResetButton();
        updateResultCounter(0);
        return;
      }

      if (emptyStateEl) {
        emptyStateEl.classList.add("hidden");
        emptyStateEl.classList.remove("flex");
      }

      var topPulses = pulses; // Display full cohort for 1-to-1 sync with ticker and comprehensive filtering
      var html = "";
      topPulses.forEach(function (p, idx) {
        var rankBadge = "";
        if (filterState.sortBy === "recent") {
          rankBadge = idx === 0 
            ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/30">⚡ LATEST</span>'
            : '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">#' + (idx + 1) + '</span>';
        } else {
          rankBadge = idx === 0 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">🔥 #1 TRENDING</span>'
                    : idx === 1 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">#2 TOP PULSE</span>'
                    : idx === 2 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-800/30">#3 TOP PULSE</span>'
                    : '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">#' + (idx + 1) + '</span>';
        }

        var tagsHtml = "";
        if (Array.isArray(p.tags)) {
          p.tags.forEach(function (tag) {
            tagsHtml += '<span class="font-mono text-[10px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 px-2 py-0.5 rounded">' + escapeHtml(tag) + '</span> ';
          });
        }

        var userVote = localStorage.getItem("pulse_voted_" + p.id);
        var upActiveClass = userVote === "up" ? "pulse-vote-btn is-upvoted" : "pulse-vote-btn";
        var downActiveClass = userVote === "down" ? "pulse-vote-btn pulse-vote-btn-down is-downvoted" : "pulse-vote-btn pulse-vote-btn-down";

        var titleHtml = escapeHtml(p.title);
        var eventLinkHtml = "";
        if (p.link_url) {
          titleHtml = '<a href="' + escapeHtml(p.link_url) + '" target="_blank" rel="noopener noreferrer" class="hover:underline flex items-center gap-1.5 no-underline hover:text-primary">' + titleHtml + ' <i class="fa-solid fa-arrow-up-right-from-square text-xs text-primary"></i></a>';
          eventLinkHtml = '<div class="mb-5"><a href="' + escapeHtml(p.link_url) + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary text-xs sm:text-sm font-bold no-underline transition-all"><i class="fa-solid fa-link text-xs"></i> Official Event / Page <i class="fa-solid fa-arrow-up-right-from-square text-[10px]"></i></a></div>';
        }

        var cleanContentText = (p.content || "")
          .replace(/<[^>]+>/g, "")
          .replace(/&lt;[^&]+&gt;/g, "")
          .trim();

        var pulseTargetUrl = window.location.origin + "/pulse/";
        var originalUrl = p.link_url || pulseTargetUrl;

        var shareText = formatPulseLinkedInPost(p.title, cleanContentText, p.tags, p.link_url);
        var linkedinShareUrl = "https://www.linkedin.com/feed/?shareActive=true&text=" + encodeURIComponent(shareText);

        var linkedinBtnHtml = '<a href="' + linkedinShareUrl + '" data-pulse-share-title="' + escapeHtml(p.title) + '" data-pulse-share-text="' + escapeHtml(shareText) + '" data-pulse-share-url="' + escapeHtml(originalUrl) + '" target="_blank" rel="noopener noreferrer" class="pulse-share-btn inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-xl text-xs font-bold bg-[#0a66c2]/10 hover:bg-[#0a66c2] text-[#0a66c2] hover:text-white transition-all no-underline shrink-0" title="Share pulse on LinkedIn">' +
          '<i class="fa-brands fa-linkedin text-sm"></i> Share' +
        '</a>';

        var inspectBtnHtml = '<button type="button" data-pulse-inspect="' + escapeHtml(p.id) + '" class="pulse-inspect-btn inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-xl text-xs font-bold font-mono bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-all border-0 cursor-pointer shrink-0" title="Inspect full update & share">' +
          '<i class="fa-solid fa-expand text-[10px]"></i> Inspect' +
        '</button>';

        var cardTransitionName = 'pulse-card-' + escapeHtml(String(p.id).replace(/[^a-zA-Z0-9_-]/g, ''));
        html += '<div id="pulse-' + escapeHtml(p.id) + '" data-pulse-id="' + escapeHtml(p.id) + '" style="view-transition-name: ' + cardTransitionName + ';" class="cloud-pulse-card scroll-mt-28 bg-white dark:bg-[#0c1220] border border-slate-200/85 dark:border-slate-800/90 hover:border-slate-300 dark:hover:border-slate-700 rounded-2xl p-5 sm:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:shadow-[0_10px_28px_-12px_rgba(15,23,42,0.12)] flex flex-col justify-between transition-all group">' +
          '<div>' +
            '<div class="flex items-center justify-between gap-2 mb-3">' +
              rankBadge +
              '<span class="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">' + formatDate(p.created_at) + '</span>' +
            '</div>' +
            '<h4 class="text-[1.125rem] sm:text-[1.0625rem] font-extrabold tracking-[-0.015em] text-slate-950 dark:text-white mb-3 leading-[1.3] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors cursor-pointer" style="text-wrap: balance;" data-pulse-inspect="' + escapeHtml(p.id) + '">' + titleHtml + '</h4>' +
            '<div class="mb-4 space-y-2 text-[0.9375rem] sm:text-[0.875rem] text-slate-600 dark:text-slate-300 leading-[1.6] font-normal">' + 
              formatPulseContentToHtml(cleanContentText) + 
            '</div>' +
            eventLinkHtml +
          '</div>' +

          '<div class="pt-4 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 flex-wrap">' +
            '<div class="flex flex-wrap gap-1.5 min-w-0">' + tagsHtml + '</div>' +

            '<div class="flex items-center gap-2 shrink-0 ml-auto">' +
              inspectBtnHtml +
              linkedinBtnHtml +
              '<div class="pulse-vote-pill inline-flex items-center flex-row flex-nowrap shrink-0 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 gap-0.5 shadow-xs">' +
                '<button data-pulse-upvote="' + p.id + '" data-upvotes="' + (p.upvotes || 0) + '" data-downvotes="' + (p.downvotes || 0) + '" class="' + upActiveClass + ' inline-flex items-center gap-1.5 px-2 py-1 rounded font-mono text-xs font-bold transition-all border-none bg-transparent cursor-pointer" title="Upvote pulse" aria-label="Upvote this cloud pulse">' +
                  '<i class="fa-solid fa-arrow-up text-[11px]"></i> <span>' + (p.score >= 0 ? '+' + p.score : p.score) + '</span>' +
                '</button>' +
                '<div class="pulse-vote-divider w-[1px] h-3.5 bg-slate-300 dark:bg-slate-600 shrink-0"></div>' +
                '<button data-pulse-downvote="' + p.id + '" data-upvotes="' + (p.upvotes || 0) + '" data-downvotes="' + (p.downvotes || 0) + '" class="' + downActiveClass + ' inline-flex items-center justify-center w-6 h-6 rounded font-mono text-xs font-bold transition-all border-none bg-transparent cursor-pointer shrink-0" title="Downvote pulse" aria-label="Downvote this cloud pulse">' +
                  '<i class="fa-solid fa-arrow-down text-[11px]"></i>' +
                '</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      });

      feedContainer.innerHTML = html;
      bindVoteEvents(topPulses);

      function scrollToTargetPulse() {
        if (window.location.hash && window.location.hash.startsWith("#pulse-")) {
          var targetId = window.location.hash.replace("#pulse-", "");
          var targetCard = document.getElementById("pulse-" + targetId);

          if (!targetCard && allLoadedPulses.some(function(p) { return String(p.id) === targetId; })) {
            activeFilter = "all";
            filterState.provider = "all";
            filterState.domain = "all";
            filterState.searchQuery = "";
            var searchInput = document.getElementById("pulse-search-input");
            if (searchInput) searchInput.value = "";
            var clearBtn = document.getElementById("pulse-search-clear");
            if (clearBtn) clearBtn.classList.add("hidden");
            var chips = document.querySelectorAll("[data-pulse-provider], [data-pulse-domain]");
            chips.forEach(function(c) {
              updatePulseChipUI(c, c.getAttribute("data-pulse-provider") === "all" || c.getAttribute("data-pulse-domain") === "all");
            });
            filterAndRenderPulses();
            targetCard = document.getElementById("pulse-" + targetId);
          }

          if (targetCard) {
            targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
            targetCard.classList.add("ring-2", "ring-primary", "shadow-xl");
            setTimeout(function() {
              targetCard.classList.remove("ring-2", "ring-primary", "shadow-xl");
            }, 3500);
          }
        }
      }
      setTimeout(scrollToTargetPulse, 200);
      window.addEventListener("hashchange", scrollToTargetPulse);
    }

    var currentPulses = [];

    function bindVoteEvents(pulsesMap) {
      currentPulses = pulsesMap || [];
      if (feedContainer.getAttribute("data-vote-bound") === "true") return;
      feedContainer.setAttribute("data-vote-bound", "true");

      feedContainer.addEventListener("click", function (e) {
        var inspectTarget = e.target.closest("[data-pulse-inspect]");
        if (inspectTarget) {
          e.preventDefault();
          var inspectId = inspectTarget.getAttribute("data-pulse-inspect");
          var pulseItem = allLoadedPulses.find(function(item) { return String(item.id) === String(inspectId); });
          if (pulseItem) {
            var pulseIdx = allLoadedPulses.findIndex(function(item) { return String(item.id) === String(inspectId); });
            var inspectRankBadge = pulseIdx === 0 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30">🔥 #1 TRENDING</span>'
                                  : pulseIdx === 1 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">#2 TOP PULSE</span>'
                                  : pulseIdx === 2 ? '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-amber-900/20 text-amber-700 dark:text-amber-300 border border-amber-800/30">#3 TOP PULSE</span>'
                                  : '<span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase tracking-wider bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">#' + (pulseIdx + 1) + '</span>';
            openPulseFocusModal(pulseItem, inspectRankBadge);
          }
          return;
        }

        var upTarget = e.target.closest("[data-pulse-upvote]");
        var downTarget = e.target.closest("[data-pulse-downvote]");
        var shareTarget = e.target.closest(".pulse-share-btn");

        if (shareTarget && navigator.share && /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
          e.preventDefault();
          var shareTitle = shareTarget.getAttribute("data-pulse-share-title");
          var shareText = shareTarget.getAttribute("data-pulse-share-text");
          var shareUrl = shareTarget.getAttribute("data-pulse-share-url");
          navigator.share({
            title: shareTitle,
            text: shareTitle + "\n\n" + shareText,
            url: shareUrl
          }).catch(function () {});
        } else if (upTarget) {
          e.preventDefault();
          var id = upTarget.getAttribute("data-pulse-upvote");
          castVote(id, "up", currentPulses);
        } else if (downTarget) {
          e.preventDefault();
          var id = downTarget.getAttribute("data-pulse-downvote");
          castVote(id, "down", currentPulses);
        }
      });
    }

    function castVote(id, clickedType, pulsesList) {
      var currentVote = localStorage.getItem("pulse_voted_" + id);
      var item = pulsesList.find(function (p) { return p.id === id; });
      if (!item) return;

      var origScore = typeof item.score === "number" ? item.score : ((item.upvotes || 0) - (item.downvotes || 0));
      var newScore = origScore;
      var newVote = currentVote;

      if (clickedType === "up") {
        if (currentVote === "up") {
          return; // Already upvoted -> locked
        } else if (currentVote === "down") {
          // Downvoted -> Neutral (+1 step)
          newScore = origScore + 1;
          newVote = null;
        } else {
          // Neutral -> Upvoted (+1 step)
          newScore = origScore + 1;
          newVote = "up";
        }
      } else if (clickedType === "down") {
        if (currentVote === "down") {
          return; // Already downvoted -> locked
        } else if (currentVote === "up") {
          // Upvoted -> Neutral (-1 step)
          newScore = origScore - 1;
          newVote = null;
        } else {
          // Neutral -> Downvoted (-1 step)
          newScore = origScore - 1;
          newVote = "down";
        }
      }

      item.score = newScore;

      // Update LocalStorage
      if (newVote) {
        localStorage.setItem("pulse_voted_" + id, newVote);
      } else {
        localStorage.removeItem("pulse_voted_" + id);
      }

      // Optimistic UI update with Google Stock Ticker animation
      var upBtn = feedContainer.querySelector('[data-pulse-upvote="' + id + '"]');
      var downBtn = feedContainer.querySelector('[data-pulse-downvote="' + id + '"]');
      var scoreSpan = upBtn ? upBtn.querySelector('span') : null;

      if (upBtn && downBtn) {
        if (newVote === "up") {
          upBtn.className = "pulse-vote-btn is-upvoted";
          downBtn.className = "pulse-vote-btn pulse-vote-btn-down";
        } else if (newVote === "down") {
          upBtn.className = "pulse-vote-btn";
          downBtn.className = "pulse-vote-btn pulse-vote-btn-down is-downvoted";
        } else {
          upBtn.className = "pulse-vote-btn";
          downBtn.className = "pulse-vote-btn pulse-vote-btn-down";
        }

        if (scoreSpan) {
          scoreSpan.textContent = (newScore >= 0 ? '+' + newScore : newScore);
          var animClass = clickedType === "up" ? "stock-ticker-up" : "stock-ticker-down";
          scoreSpan.classList.remove("stock-ticker-up", "stock-ticker-down");
          requestAnimationFrame(function() {
            scoreSpan.classList.add(animClass);
          });
          setTimeout(function() {
            scoreSpan.classList.remove(animClass);
          }, 450);
        }
      }

      // Sync background payload to Supabase without triggering full DOM rebuild
      var payload = { score: newScore };
      if (supabase) {
        supabase.from("cloud_pulses").update(payload).eq("id", id).then().catch();
      } else {
        fetch(config.url + "/rest/v1/cloud_pulses?id=eq." + id, {
          method: "PATCH",
          headers: {
            "apikey": config.anonKey,
            "Authorization": "Bearer " + config.anonKey,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        });
      }
    }

    // Admin Modal & Secret Access Triggers
    var adminModal = document.getElementById("pulse-admin-modal");
    var openBtn = document.querySelector("[data-open-pulse-admin]");
    var closeBtn = document.querySelector("[data-close-pulse-admin]");
    var adminForm = document.querySelector("[data-pulse-admin-form]");
    var statusElem = document.querySelector("[data-pulse-admin-status]");

    if (openBtn && adminModal) {
      openBtn.addEventListener("click", function () {
        adminModal.classList.remove("hidden");
      });
    }

    // Secret URL Hash (#admin) or Keyboard Shortcut (Ctrl+Shift+P) trigger
    if (adminModal) {
      if (window.location.hash === "#admin") {
        adminModal.classList.remove("hidden");
      }

      window.addEventListener("keydown", function (e) {
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "P" || e.key === "p")) {
          e.preventDefault();
          adminModal.classList.toggle("hidden");
        }
      });
    }

    if (closeBtn && adminModal) {
      closeBtn.addEventListener("click", function () {
        adminModal.classList.add("hidden");
      });
    }

    if (adminModal) {
      adminModal.addEventListener("click", function (e) {
        if (e.target === adminModal) adminModal.classList.add("hidden");
      });
    }

    if (adminForm) {
      adminForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var formData = new FormData(adminForm);
        var passcode = (formData.get("passcode") || "").trim();
        var title = (formData.get("title") || "").trim();
        var content = (formData.get("content") || "").trim();
        var linkUrl = (formData.get("link_url") || "").trim();
        var tagsRaw = (formData.get("tags") || "").trim();

        if (passcode !== "1526" && passcode !== "admin") {
          if (statusElem) {
            statusElem.textContent = "Invalid passcode!";
            statusElem.className = "text-xs font-semibold mr-auto text-rose-500";
          }
          return;
        }

        var tagsArr = tagsRaw.split(",").map(function (t) {
          var trimmed = t.trim();
          return trimmed.startsWith("#") ? trimmed : "#" + trimmed;
        }).filter(function (t) { return t.length > 1; });

        if (statusElem) {
          statusElem.textContent = "Publishing pulse...";
          statusElem.className = "text-xs font-semibold mr-auto text-primary animate-pulse";
        }

        var payload = {
          title: title,
          content: content,
          tags: tagsArr,
          upvotes: 1,
          downvotes: 0,
          score: 1,
          author: "Tharun Vempati"
        };

        if (linkUrl) {
          payload.link_url = linkUrl;
        }

        fetch(config.url + "/rest/v1/cloud_pulses", {
          method: "POST",
          headers: {
            "apikey": config.anonKey,
            "Authorization": "Bearer " + config.anonKey,
            "Content-Type": "application/json",
            "Prefer": "return=representation"
          },
          body: JSON.stringify(payload)
        })
        .then(function (res) {
          if (res.ok) {
            if (statusElem) {
              statusElem.textContent = "Published live! 🎉";
              statusElem.className = "text-xs font-semibold mr-auto text-emerald-500";
            }
            adminForm.reset();
            setTimeout(function () {
              if (adminModal) adminModal.classList.add("hidden");
              if (statusElem) statusElem.textContent = "";
              if (window.location.pathname.indexOf("pulse-admin") !== -1) {
                window.location.href = "/pulse/";
              } else {
                fetchPulses();
              }
            }, 1000);
          } else {
            if (statusElem) {
              statusElem.textContent = "Failed to publish.";
              statusElem.className = "text-xs font-semibold mr-auto text-rose-500";
            }
          }
        })
        .catch(function () {
          if (statusElem) {
            statusElem.textContent = "Network error.";
            statusElem.className = "text-xs font-semibold mr-auto text-rose-500";
          }
        });
      });
    }

    // Initial fetch
    fetchPulses();
  }

  /* ── 9b. Live Pulse Micro-Blog Headline Rotator ── */
  function initPulseTicker() {
    var container = document.getElementById("pulse-rotator-bar");
    if (!container) return;

    var marquee = document.querySelector("[data-pulse-ticker-marquee]");
    if (!marquee) return;

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var READ_STORAGE_KEY = "gcloudcafe_read_pulse_ids";

    function getReadPulseMap() {
      try {
        var raw = localStorage.getItem(READ_STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return {};
    }

    function markPulseAsRead(pulseId) {
      if (!pulseId) return;
      try {
        var map = getReadPulseMap();
        map[String(pulseId)] = Date.now();
        localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(map));
      } catch (e) {}
    }

    function formatTimeAgo(dateStr) {
      if (!dateStr) return "Recently";
      var d = new Date(dateStr);
      if (isNaN(d.getTime())) return "Recently";
      var diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
      if (diffSec < 60) return "just now";
      var diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return diffMin + "m ago";
      var diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return diffHours + "h ago";
      var diffDays = Math.floor(diffHours / 24);
      if (diffDays === 1) return "yesterday";
      if (diffDays < 7) return diffDays + "d ago";
      var months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      return months[d.getMonth()] + " " + d.getDate();
    }

    function getTagMeta(tags) {
      var raw = (Array.isArray(tags) && tags[0]) ? tags[0].replace(/^#/, "").toUpperCase() : "CLOUD";
      if (raw === "GOOGLECLOUD" || raw === "GCP") return { label: "GCP", cls: "ticker-tag-gcp" };
      if (raw === "KUBERNETES" || raw === "K8S" || raw === "CNCF") return { label: "K8S", cls: "ticker-tag-k8s" };
      if (raw === "AWS") return { label: "AWS", cls: "ticker-tag-aws" };
      if (raw === "AZURE" || raw === "MICROSOFT") return { label: "AZURE", cls: "ticker-tag-azure" };
      if (raw === "OPENSHIFT" || raw === "REDHAT") return { label: "OPENSHIFT", cls: "ticker-tag-redhat" };
      if (raw === "SECURITY" || raw === "TLS") return { label: "SECURITY", cls: "ticker-tag-security" };
      return { label: raw, cls: "ticker-tag-default" };
    }

    var currentIndex = 0;
    var totalSlides = 0;
    var isPaused = false;
    var rotateTimeout = null;
    var currentSlideDelay = 9500;

    function getSlides() {
      return marquee.querySelectorAll("[data-ticker-slide]");
    }

    function scheduleNextSlide(delay) {
      if (rotateTimeout) clearTimeout(rotateTimeout);
      currentSlideDelay = delay || 9500;
      rotateTimeout = setTimeout(function() {
        if (!isPaused) {
          nextSlide();
        } else {
          // If paused by user touch or hover, keep checking every 1s
          scheduleNextSlide(1000);
        }
      }, currentSlideDelay);
    }

    function renderAllCaughtUp() {
      if (rotateTimeout) {
        clearTimeout(rotateTimeout);
        rotateTimeout = null;
      }
      marquee.innerHTML = '<div class="ticker-rotator-item is-active w-full flex items-center justify-between text-slate-600 dark:text-slate-300 px-1">'
        + '<a href="/pulse/" class="inline-flex items-center gap-2 text-[13px] sm:text-[14px] text-emerald-600 dark:text-emerald-400 font-medium hover:underline no-underline">'
        + '<span class="text-emerald-500 font-bold">✓</span>'
        + '<span>All caught up! Explore Cloud Pulse Newsroom →</span>'
        + '</a>'
        + '</div>';
    }

    function showSlide(nextIndex) {
      var slides = getSlides();
      totalSlides = slides.length;
      if (totalSlides === 0) return;

      var prevIndex = currentIndex;
      currentIndex = (nextIndex + totalSlides) % totalSlides;

      slides.forEach(function(slide, idx) {
        slide.classList.remove("is-active", "is-prev", "is-next", "opacity-100", "opacity-0", "translate-y-0", "translate-y-2", "-translate-y-2", "pointer-events-auto", "pointer-events-none");
        var isCurrent = (idx === currentIndex);
        if (isCurrent) {
          slide.classList.add("is-active");
          slide.setAttribute("aria-hidden", "false");
          slide.querySelectorAll("a, button").forEach(function(el) { el.setAttribute("tabindex", "0"); });

          // Smart Overflow Headline Auto-Pan: Allows reading 100% of the headline calmly and without any clicks
          var titleContainer = slide.querySelector(".ticker-title-container");
          var titleEl = slide.querySelector(".ticker-title");
          var activeSlideTime = 9500; // Calm default reading duration for standard headlines

          if (titleContainer && titleEl) {
            titleEl.classList.remove("ticker-auto-pan");
            titleEl.style.removeProperty("--ticker-pan-offset");
            titleEl.style.removeProperty("--ticker-pan-duration");
            titleEl.style.removeProperty("transform");

            setTimeout(function() {
              var overflowDist = titleEl.scrollWidth - titleContainer.clientWidth;
              if (overflowDist > 6) {
                // Dynamic pacing: ~1s initial hold, smooth reading glide, brief hold at end, and return
                var panDuration = Math.max(9.5, Math.min(13.5, 7.5 + (overflowDist / 38)));
                titleEl.style.setProperty("--ticker-pan-offset", "-" + (overflowDist + 16) + "px");
                titleEl.style.setProperty("--ticker-pan-duration", panDuration.toFixed(1) + "s");
                titleEl.classList.add("ticker-auto-pan");
                activeSlideTime = Math.round(panDuration * 1000) + 400;
              }
              scheduleNextSlide(activeSlideTime);
            }, 60);
          } else {
            scheduleNextSlide(activeSlideTime);
          }
        } else if (idx === prevIndex) {
          slide.classList.add("is-prev");
          slide.setAttribute("aria-hidden", "true");
          slide.querySelectorAll("a, button").forEach(function(el) { el.setAttribute("tabindex", "-1"); });
        } else {
          slide.classList.add("is-next");
          slide.setAttribute("aria-hidden", "true");
          slide.querySelectorAll("a, button").forEach(function(el) { el.setAttribute("tabindex", "-1"); });
        }
      });
    }

    function nextSlide() {
      showSlide(currentIndex + 1);
    }

    function startAutoRotate() {
      scheduleNextSlide(currentSlideDelay);
    }

    // Wire up Mobile Complete Visibility Drawer
    var mobileDrawer = document.getElementById("pulse-mobile-drawer");
    var drawerTitle = document.getElementById("pulse-drawer-title");
    var drawerTag = document.getElementById("pulse-drawer-tag");
    var drawerTime = document.getElementById("pulse-drawer-time");
    var drawerLink = document.getElementById("pulse-drawer-full-link");
    var drawerCloseBtn = document.getElementById("pulse-drawer-close-btn");
    var drawerMarkReadBtn = document.getElementById("pulse-drawer-mark-read-btn");
    var currentDrawerPulseId = null;

    function openMobileDrawer(slide) {
      if (!mobileDrawer || !slide) return;
      var title = slide.getAttribute("data-pulse-title") || (slide.querySelector(".ticker-title") ? slide.querySelector(".ticker-title").textContent.trim() : "");
      var tag = slide.getAttribute("data-pulse-tag") || (slide.querySelector(".ticker-tag") ? slide.querySelector(".ticker-tag").textContent.trim() : "CLOUD");
      var tagClass = slide.getAttribute("data-pulse-tag-class") || "ticker-tag-default";
      var time = slide.getAttribute("data-pulse-time") || (slide.querySelector(".ticker-time-badge") ? slide.querySelector(".ticker-time-badge").textContent.trim() : "Recently");
      var pulseId = slide.getAttribute("data-pulse-id");
      var linkEl = slide.querySelector("a.ticker-item");
      var link = linkEl ? linkEl.getAttribute("href") : "/pulse/";

      currentDrawerPulseId = pulseId;
      if (drawerTitle) drawerTitle.textContent = title;
      if (drawerTag) {
        drawerTag.textContent = tag;
        drawerTag.className = "ticker-tag text-[10px] " + tagClass;
      }
      if (drawerTime) drawerTime.textContent = time;
      if (drawerLink) drawerLink.setAttribute("href", link);

      mobileDrawer.classList.remove("hidden");
      isPaused = true;
    }

    function closeMobileDrawer() {
      if (!mobileDrawer) return;
      mobileDrawer.classList.add("hidden");
      isPaused = false;
    }

    if (drawerCloseBtn) {
      drawerCloseBtn.addEventListener("click", closeMobileDrawer);
    }

    if (drawerMarkReadBtn) {
      drawerMarkReadBtn.addEventListener("click", function() {
        if (currentDrawerPulseId) {
          markPulseAsRead(currentDrawerPulseId);
          var activeSlide = container.querySelector('[data-pulse-id="' + currentDrawerPulseId + '"]');
          if (activeSlide) {
            var readBtn = activeSlide.querySelector("[data-pulse-mark-read]");
            if (readBtn) readBtn.click();
          }
        }
        closeMobileDrawer();
      });
    }

    // Delegate expand button click on mobile
    marquee.addEventListener("click", function(e) {
      var expandBtn = e.target.closest(".ticker-mobile-expand-btn");
      if (expandBtn) {
        e.preventDefault();
        e.stopPropagation();
        var slide = expandBtn.closest(".ticker-rotator-item");
        if (mobileDrawer && !mobileDrawer.classList.contains("hidden")) {
          closeMobileDrawer();
        } else {
          openMobileDrawer(slide);
        }
      }
    });

    document.addEventListener("click", function(e) {
      if (mobileDrawer && !mobileDrawer.classList.contains("hidden")) {
        if (!mobileDrawer.contains(e.target) && !container.contains(e.target)) {
          closeMobileDrawer();
        }
      }
    });

    // Auto-pause smoothly on hover/touch so user can easily read at their own pace without rush
    container.addEventListener("mouseenter", function() { isPaused = true; });
    container.addEventListener("mouseleave", function() { isPaused = false; });
    container.addEventListener("touchstart", function() { isPaused = true; }, { passive: true });
    container.addEventListener("touchend", function() { isPaused = false; }, { passive: true });

    // Handle "Mark as read" click via event delegation
    marquee.addEventListener("click", function(e) {
      var markBtn = e.target.closest("[data-pulse-mark-read]");
      if (!markBtn) return;
      e.preventDefault();
      e.stopPropagation();

      var pulseId = markBtn.getAttribute("data-pulse-mark-read");
      if (pulseId) {
        markPulseAsRead(pulseId);
      }

      var slide = markBtn.closest("[data-ticker-slide]");
      if (slide) {
        slide.style.transition = "opacity 0.25s ease, transform 0.25s ease";
        slide.style.opacity = "0";
        slide.style.transform = "translateX(24px)";
        setTimeout(function() {
          if (slide.parentNode) slide.parentNode.removeChild(slide);
          var remaining = getSlides();
          if (remaining.length === 0) {
            renderAllCaughtUp();
          } else {
            remaining.forEach(function(s, idx) {
              s.setAttribute("data-ticker-slide", idx);
            });
            showSlide(currentIndex % remaining.length);
          }
        }, 260);
      }
    });

    // Clean up read slides from pre-rendered static HTML
    function filterReadStaticSlides() {
      var readMap = getReadPulseMap();
      var slides = getSlides();
      slides.forEach(function(s) {
        var id = s.getAttribute("data-pulse-id");
        if (id && readMap[String(id)]) {
          s.remove();
        }
      });
      var remaining = getSlides();
      if (remaining.length === 0) {
        renderAllCaughtUp();
      } else {
        remaining.forEach(function(s, idx) {
          s.setAttribute("data-ticker-slide", idx);
        });
        showSlide(0);
        startAutoRotate();
      }
    }

    filterReadStaticSlides();

    // Supabase Live Sync (1-to-1 parity with newsroom feed)
    var queryUrl = config.url + "/rest/v1/cloud_pulses?status=eq.approved&order=created_at.desc&limit=30";
    fetch(queryUrl, {
      headers: {
        "apikey": config.anonKey,
        "Authorization": "Bearer " + config.anonKey
      }
    })
    .then(function(res) { return res.json(); })
    .then(function(data) {
      if (!Array.isArray(data) || data.length === 0) return;

      var seenTickerUrls = Object.create(null);
      var seenTickerTitles = Object.create(null);
      data = data.filter(function(item) {
        if (!item) return false;
        var u = (item.link_url || item.url || "").trim().split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();
        var t = (item.title || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
        if ((u && seenTickerUrls[u]) || (t && seenTickerTitles[t])) return false;
        if (u) seenTickerUrls[u] = true;
        if (t) seenTickerTitles[t] = true;
        return true;
      });

      var sorted = sortCohortByScore(data).slice(0, 10);
      var readMap = getReadPulseMap();
      var unreadSorted = sorted.filter(function(item) {
        return !readMap[String(item.id)];
      });

      if (unreadSorted.length === 0) {
        renderAllCaughtUp();
        return;
      }

      // Display top 3 unread pulses one by one
      var top3 = unreadSorted.slice(0, 3);
      var itemsHtml = "";
      top3.forEach(function(item, idx) {
        var tagMeta = getTagMeta(item.tags);
        var safeTitle = escapeHtml(item.title || "Cloud Pulse Update");
        var pulsePostLink = "/pulse/#pulse-" + encodeURIComponent(item.id || "");
        var isFirst = idx === 0;
        var timeAgo = formatTimeAgo(item.created_at || item.updated_at);
        var pulseId = item.id ? String(item.id) : "";

        var trendBadge = idx === 0 
          ? '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-black uppercase tracking-wider bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30 shrink-0 select-none"><i class="fa-solid fa-fire text-[9px] text-amber-500 animate-pulse"></i><span class="hidden xs:inline">TOP STORY</span></span>'
          : '<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-sky-500/10 text-sky-700 dark:text-sky-400 border border-sky-500/25 shrink-0 select-none"><i class="fa-solid fa-bolt text-[9px] text-sky-500"></i><span class="hidden xs:inline">TRENDING</span></span>';

        itemsHtml += '<div class="ticker-rotator-item absolute inset-0 flex items-center justify-between gap-1.5 sm:gap-2 '
          + (isFirst ? 'is-active' : 'is-next')
          + '" data-ticker-slide="' + idx + '" data-pulse-id="' + escapeHtml(pulseId) + '" data-pulse-title="' + escapeHtml(safeTitle) + '" data-pulse-tag="' + escapeHtml(tagMeta.label) + '" data-pulse-tag-class="' + escapeHtml(tagMeta.cls) + '" data-pulse-time="' + escapeHtml(timeAgo) + '" aria-hidden="' + (isFirst ? 'false' : 'true') + '">'
          + '<a href="' + pulsePostLink + '" class="ticker-item group/item inline-flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 no-underline overflow-hidden" tabindex="' + (isFirst ? '0' : '-1') + '">'
          + '<span class="ticker-tag ' + tagMeta.cls + ' shrink-0">' + escapeHtml(tagMeta.label) + '</span>'
          + trendBadge
          + '<div class="ticker-title-container overflow-hidden min-w-0 flex-1 relative flex items-center">'
          + '<span class="ticker-title font-sans font-medium text-[13.5px] sm:text-[14.5px] md:text-[15px] text-slate-800 dark:text-slate-100 group-hover/item:text-sky-600 dark:group-hover/item:text-sky-400 transition-colors whitespace-nowrap" title="' + escapeHtml(safeTitle) + '">' + safeTitle + '</span>'
          + '</div>'
          + '<span class="ticker-time-badge text-[11px] sm:text-[12px] font-mono text-slate-500 dark:text-slate-400 shrink-0 hidden md:inline-flex items-center gap-1">' + escapeHtml(timeAgo) + '</span>'
          + '</a>'
          + '<button type="button" class="ticker-mark-read-btn inline-flex items-center justify-center min-w-[32px] min-h-[32px] sm:min-w-0 sm:min-h-0 sm:h-7 px-2 sm:px-2.5 py-1 text-xs font-mono text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 dark:hover:bg-emerald-500/15 rounded-lg border border-slate-300/80 dark:border-slate-700/80 hover:border-emerald-500/40 transition-all shrink-0 active:scale-95 cursor-pointer shadow-2xs" data-pulse-mark-read="' + escapeHtml(pulseId) + '" title="Mark as read (hide from ticker)" aria-label="Mark as read" tabindex="' + (isFirst ? '0' : '-1') + '">'
          + '<i class="fa-solid fa-check text-xs text-emerald-600 dark:text-emerald-400"></i>'
          + '<span class="hidden sm:inline font-medium">Mark as read</span>'
          + '</button>'
          + '</div>';
      });

      marquee.innerHTML = itemsHtml;
      showSlide(0);
      startAutoRotate();
    })
    .catch(function(err) {
      // Pre-rendered static slides remain in place
    });
  }


  function getCurrentQuarterInfo(nowDate) {
    var now = nowDate || new Date();
    var year = now.getFullYear();
    var month = now.getMonth();

    var quarterNum = Math.floor(month / 3) + 1;
    var quarterLabel = "Q" + quarterNum + " " + year;
    var quarterKey = "Q" + quarterNum + "_" + year;

    var nextQuarterMonth = quarterNum * 3;
    var resetYear = nextQuarterMonth === 12 ? year + 1 : year;
    var resetMonth = nextQuarterMonth === 12 ? 0 : nextQuarterMonth;

    var resetDate = new Date(resetYear, resetMonth, 1, 0, 0, 0);

    var prevQuarterNum = quarterNum === 1 ? 4 : quarterNum - 1;
    var prevQuarterYear = quarterNum === 1 ? year - 1 : year;
    var prevQuarterLabel = "Q" + prevQuarterNum + " " + prevQuarterYear;

    var diffMs = resetDate.getTime() - now.getTime();
    var daysLeft = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    var hoursLeft = Math.max(0, Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)));

    var monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var resetFormattedStr = monthNames[resetMonth] + " 1, " + resetYear;

    return {
      quarterNum: quarterNum,
      year: year,
      quarterLabel: quarterLabel,
      quarterKey: quarterKey,
      prevQuarterLabel: prevQuarterLabel,
      resetDate: resetDate,
      daysLeft: daysLeft,
      hoursLeft: hoursLeft,
      resetFormattedStr: resetFormattedStr
    };
  }

  /* ── Forever Cloud Provider Poll & Community Benchmark ── */
  function initCloudProviderPollSystem() {
    var container = document.querySelector("[data-cloud-poll-container]");
    if (!container) return;

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var qInfo = getCurrentQuarterInfo();

    // Update Header Labels & Badges
    document.querySelectorAll("[data-poll-quarter-label]").forEach(function (el) { el.textContent = qInfo.quarterLabel; });
    document.querySelectorAll("[data-poll-quarter-name]").forEach(function (el) { el.textContent = qInfo.quarterLabel; });

    var resetBadge = document.querySelector("[data-poll-reset-badge]");
    if (resetBadge) {
      resetBadge.innerHTML = '<i class="fa-solid fa-hourglass-half text-sky-500"></i> Resets in ' + qInfo.daysLeft + 'd ' + qInfo.hoursLeft + 'h (' + qInfo.resetFormattedStr + ')';
    }

    var championBadge = document.querySelector("[data-poll-champion-badge]");
    if (championBadge) {
      championBadge.classList.remove("hidden");
      championBadge.innerHTML = '<i class="fa-solid fa-trophy text-amber-500"></i> ' + qInfo.quarterLabel + ' Live Competition — Be the first to vote!';
    }

    var pollData = [
      { provider: "GCP", votes: 0, today_votes: 0 },
      { provider: "AWS", votes: 0, today_votes: 0 },
      { provider: "AZURE", votes: 0, today_votes: 0 },
      { provider: "OTHERS", votes: 0, today_votes: 0 }
    ];

    function fetchPollData() {
      fetch(config.url + "/rest/v1/cloud_provider_polls?provider=in.(GCP,AWS,AZURE,OTHERS)&select=*", {
        headers: {
          "apikey": config.anonKey,
          "Authorization": "Bearer " + config.anonKey,
          "Cache-Control": "no-cache",
          "Pragma": "no-cache"
        }
      })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (Array.isArray(data) && data.length > 0) {
          pollData = data.filter(function (r) {
            return ["GCP", "AWS", "AZURE", "OTHERS"].indexOf(r.provider) !== -1;
          });
        }
        renderPollUI();
      })
      .catch(function () {
        renderPollUI();
      });
    }

    function renderPollUI() {
      var totalVotes = pollData.reduce(function (acc, row) { return acc + (row.votes || 0); }, 0);
      var userVotedProvider = localStorage.getItem("gcloudcafe_voted_provider_" + qInfo.quarterKey);

      var todayLeader = pollData.slice().sort(function (a, b) { return (b.today_votes || 0) - (a.today_votes || 0); })[0];
      var quarterLeader = pollData.slice().sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); })[0];

      pollData.forEach(function (row) {
        var provider = row.provider;
        var votes = row.votes || 0;
        var percent = totalVotes > 0 ? ((votes / totalVotes) * 100).toFixed(1) : "0.0";

        var percentElem = container.querySelector('[data-provider-percent="' + provider + '"]');
        var barElem = container.querySelector('[data-provider-bar="' + provider + '"]');
        var votesElem = container.querySelector('[data-provider-votes="' + provider + '"]');
        var btnElem = container.querySelector('[data-poll-vote="' + provider + '"]');

        if (percentElem) percentElem.textContent = percent + "%";
        if (barElem) barElem.style.width = percent + "%";
        if (votesElem) votesElem.textContent = votes + " votes (" + percent + "%)";

        if (btnElem) {
          if (userVotedProvider === provider) {
            btnElem.innerHTML = '<i class="fa-solid fa-circle-check mr-1"></i> Voted';
            btnElem.className = "px-2.5 py-1 rounded font-mono text-[11px] font-bold border-none bg-emerald-600 text-white shadow-xs cursor-default";
            btnElem.disabled = true;
          } else if (userVotedProvider) {
            btnElem.innerHTML = '<i class="fa-solid fa-thumbs-up mr-1"></i> Vote';
            btnElem.className = "px-2.5 py-1 rounded font-mono text-[11px] font-bold border-none bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-600 opacity-50 cursor-not-allowed";
            btnElem.disabled = true;
          }
        }
      });

      // Update Trend Insight Badge
      var trendBadge = document.querySelector("[data-poll-trend-badge]");
      if (trendBadge) {
        if (totalVotes === 0) {
          trendBadge.innerHTML = '<i class="fa-solid fa-fire text-amber-500 animate-pulse"></i> <strong>TODAY\'S TREND:</strong> No votes cast yet for ' + qInfo.quarterLabel + '. Be the first to vote!';
        } else if (todayLeader && quarterLeader) {
          var qPercent = ((quarterLeader.votes || 0) / totalVotes * 100).toFixed(1);
          trendBadge.innerHTML = '<i class="fa-solid fa-fire text-amber-500 animate-pulse"></i> <strong>TODAY\'S TREND:</strong> ' + todayLeader.provider + ' leads ' + qInfo.quarterLabel + ' today (+' + (todayLeader.today_votes || 0) + ' votes) &nbsp;|&nbsp; 🏆 <strong>CURRENT ' + qInfo.quarterLabel + ' LEADER:</strong> ' + quarterLeader.provider + ' (' + qPercent + '%)';
        }
      }

      bindPollEvents();
    }

    function bindPollEvents() {
      container.querySelectorAll("[data-poll-vote]").forEach(function (btn) {
        if (btn.getAttribute("data-poll-bound") === "true") return;
        btn.setAttribute("data-poll-bound", "true");

        btn.addEventListener("click", function (e) {
          e.preventDefault();
          var provider = this.getAttribute("data-poll-vote");
          castProviderVote(provider);
        });
      });
    }

    function castProviderVote(provider) {
      var userVotedProvider = localStorage.getItem("gcloudcafe_voted_provider_" + qInfo.quarterKey);
      if (userVotedProvider) return; // Deduplicated per quarter

      localStorage.setItem("gcloudcafe_voted_provider_" + qInfo.quarterKey, provider);

      var row = pollData.find(function (r) { return r.provider === provider; });
      var newVotes = row ? (row.votes || 0) + 1 : 1;
      var newToday = row ? (row.today_votes || 0) + 1 : 1;

      if (row) {
        row.votes = newVotes;
        row.today_votes = newToday;
      }

      renderPollUI();

      // Sync atomic update to Supabase by provider name
      fetch(config.url + "/rest/v1/cloud_provider_polls?provider=eq." + provider, {
        method: "PATCH",
        headers: {
          "apikey": config.anonKey,
          "Authorization": "Bearer " + config.anonKey,
          "Content-Type": "application/json",
          "Prefer": "return=representation"
        },
        body: JSON.stringify({ votes: newVotes, today_votes: newToday, updated_at: new Date().toISOString() })
      })
      .then(function () {
        setTimeout(fetchPollData, 500);
      })
      .catch(function (err) {
        console.error("Poll vote sync error:", err);
      });
    }

    renderPollUI();
    fetchPollData();
    setInterval(function () {
      if (document.hidden) return;
      fetchPollData();
    }, 30000);
  }



  /* ── 13. Author Proposal Submission System (Figma ByteDepth Community) ── */
  function initAuthorProposalSystem() {
    var modal = document.getElementById("author-proposal-modal");
    var openBtn = document.getElementById("open-proposal-modal-btn");
    var closeBtn = document.getElementById("close-proposal-modal-btn");
    var cancelBtn = document.getElementById("proposal-cancel-btn");
    var form = document.getElementById("author-proposal-form");
    var modalCard = document.getElementById("author-proposal-modal-card");

    var nameInput = document.getElementById("proposal-name");
    var emailInput = document.getElementById("proposal-email");
    var categorySelect = document.getElementById("proposal-category");
    var timeframeSelect = document.getElementById("proposal-timeframe");
    var titleInput = document.getElementById("proposal-title");
    var outlineInput = document.getElementById("proposal-outline");
    var portfolioInput = document.getElementById("proposal-portfolio");
    var charCountEl = document.getElementById("proposal-char-count");
    var statusBanner = document.getElementById("proposal-status-banner");
    var submitBtn = document.getElementById("proposal-submit-btn");

    var formContainer = document.getElementById("proposal-form-container");
    var successView = document.getElementById("proposal-success-view");
    var successBadge = document.getElementById("proposal-success-badge");
    var successTitle = document.getElementById("proposal-success-title");
    var successEmail = document.getElementById("proposal-success-email");
    var anotherBtn = document.getElementById("proposal-another-btn");
    var doneBtn = document.getElementById("proposal-done-btn");

    if (!modal || !openBtn) return;

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    function openModal() {
      modal.classList.remove("opacity-0", "pointer-events-none");
      modal.classList.add("opacity-100", "pointer-events-auto");
      if (modalCard) {
        modalCard.classList.remove("scale-95");
        modalCard.classList.add("scale-100");
      }
      document.body.style.overflow = "hidden";
      if (nameInput) setTimeout(function () { nameInput.focus(); }, 100);
    }

    function closeModal() {
      modal.classList.add("opacity-0", "pointer-events-none");
      modal.classList.remove("opacity-100", "pointer-events-auto");
      if (modalCard) {
        modalCard.classList.add("scale-95");
        modalCard.classList.remove("scale-100");
      }
      document.body.style.overflow = "";
    }

    openBtn.addEventListener("click", openModal);
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    if (doneBtn) doneBtn.addEventListener("click", closeModal);

    // Close on backdrop click
    modal.addEventListener("click", function (e) {
      if (e.target === modal) closeModal();
    });

    // Close on Escape key
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !modal.classList.contains("opacity-0")) {
        closeModal();
      }
    });

    // Character counter for outline
    if (outlineInput && charCountEl) {
      outlineInput.addEventListener("input", function () {
        var len = outlineInput.value.trim().length;
        charCountEl.textContent = len + " / 30 min chars";
        if (len >= 30) {
          charCountEl.className = "font-mono text-[11px] text-emerald-500 font-semibold";
        } else {
          charCountEl.className = "font-mono text-[11px] text-amber-500 font-semibold";
        }
      });
    }

    // Helper: show error
    function setError(inputEl, errorId, msg) {
      var errEl = document.getElementById(errorId);
      if (errEl) {
        if (msg) {
          errEl.textContent = msg;
          errEl.classList.remove("hidden");
          inputEl.classList.add("border-red-500", "ring-1", "ring-red-500");
        } else {
          errEl.textContent = "";
          errEl.classList.add("hidden");
          inputEl.classList.remove("border-red-500", "ring-1", "ring-red-500");
        }
      }
    }

    // Clear error on input
    if (nameInput) nameInput.addEventListener("input", function () { setError(nameInput, "proposal-name-error", ""); });
    if (emailInput) emailInput.addEventListener("input", function () { setError(emailInput, "proposal-email-error", ""); });
    if (titleInput) titleInput.addEventListener("input", function () { setError(titleInput, "proposal-title-error", ""); });
    if (outlineInput) outlineInput.addEventListener("input", function () { setError(outlineInput, "proposal-outline-error", ""); });

    // "Submit Another" button
    if (anotherBtn) {
      anotherBtn.addEventListener("click", function () {
        if (form) form.reset();
        if (charCountEl) {
          charCountEl.textContent = "0 / 30 min chars";
          charCountEl.className = "font-mono text-[11px] text-slate-400 dark:text-slate-500";
        }
        if (statusBanner) statusBanner.classList.add("hidden");
        if (successView) successView.classList.add("hidden");
        if (formContainer) formContainer.classList.remove("hidden");
        if (nameInput) setTimeout(function () { nameInput.focus(); }, 50);
      });
    }

    // Form Submission
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();

        var isValid = true;
        var nameVal = nameInput ? nameInput.value.trim() : "";
        var emailVal = emailInput ? emailInput.value.trim().toLowerCase() : "";
        var categoryVal = categorySelect ? categorySelect.value : "Kubernetes";
        var timeframeVal = timeframeSelect ? timeframeSelect.value : "2-3 Weeks";
        var titleVal = titleInput ? titleInput.value.trim() : "";
        var outlineVal = outlineInput ? outlineInput.value.trim() : "";
        var portfolioVal = portfolioInput ? portfolioInput.value.trim() : "";

        // Validate Name
        if (!nameVal || nameVal.length < 2) {
          setError(nameInput, "proposal-name-error", "Please provide your full name (minimum 2 characters).");
          isValid = false;
        } else {
          setError(nameInput, "proposal-name-error", "");
        }

        // Validate Email (RFC regex)
        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailVal || !emailRegex.test(emailVal)) {
          setError(emailInput, "proposal-email-error", "Please provide a valid email address for editorial feedback.");
          isValid = false;
        } else {
          setError(emailInput, "proposal-email-error", "");
        }

        // Validate Title
        if (!titleVal || titleVal.length < 5) {
          setError(titleInput, "proposal-title-error", "Please provide a working title (at least 5 characters).");
          isValid = false;
        } else {
          setError(titleInput, "proposal-title-error", "");
        }

        // Validate Outline
        if (!outlineVal || outlineVal.length < 30) {
          setError(outlineInput, "proposal-outline-error", "Please provide an outline or abstract of at least 30 characters.");
          isValid = false;
        } else {
          setError(outlineInput, "proposal-outline-error", "");
        }

        if (!isValid) {
          var firstErr = form.querySelector(".border-red-500");
          if (firstErr) firstErr.focus();
          return;
        }

        // Submission state
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1.5"></i> Submitting...';
        }

        var propId = "PROP-" + Math.floor(1000 + Math.random() * 9000);
        var proposalData = {
          id: propId,
          created_at: new Date().toISOString(),
          name: nameVal,
          email: emailVal,
          category: categoryVal,
          delivery_timeframe: timeframeVal,
          title: titleVal,
          outline: outlineVal,
          sample_url: portfolioVal,
          status: "pending"
        };

        // Dual persistence: 1. Persistent Local Storage
        try {
          var existing = JSON.parse(localStorage.getItem("gcloudcafe_author_proposals") || "[]");
          existing.unshift(proposalData);
          localStorage.setItem("gcloudcafe_author_proposals", JSON.stringify(existing));
        } catch (storageErr) {
          console.warn("Local proposal storage note:", storageErr);
        }

        // Dual persistence: 2. Attempt Supabase REST POST (safe background sync)
        fetch(config.url + "/rest/v1/author_proposals", {
          method: "POST",
          headers: {
            "apikey": config.anonKey,
            "Authorization": "Bearer " + config.anonKey,
            "Content-Type": "application/json",
            "Prefer": "return=minimal"
          },
          body: JSON.stringify(proposalData)
        })
        .then(function (res) {
          if (!res.ok) console.log("Supabase author_proposals sync response:", res.status);
        })
        .catch(function (err) {
          console.log("Supabase author_proposals note:", err);
        })
        .finally(function () {
          // Complete submission UI transition
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<span>Submit Proposal</span><i class="fa-solid fa-paper-plane text-[11px] ml-1.5"></i>';
          }

          if (successBadge) successBadge.textContent = "#" + propId;
          if (successTitle) successTitle.textContent = titleVal;
          if (successEmail) successEmail.textContent = emailVal;

          if (formContainer) formContainer.classList.add("hidden");
          if (successView) successView.classList.remove("hidden");
        });

      });
    }
  }


  /* ── Weekly Architecture Opinion & Question Poll System ── */
  function initWeeklyOpinionPollSystem() {
    var widget = document.getElementById("weekly-opinion-poll-widget");
    if (!widget) return;

    var container = widget.querySelector("[data-weekly-poll-container]");
    if (!container) return;

    var currentInfo = (typeof getCurrentISOWeekInfo === "function") ? getCurrentISOWeekInfo() : { year: 2026, weekNumber: 41, id: "week-2026-41" };
    var adminOverrideId = null;
    try { adminOverrideId = localStorage.getItem("gcloudcafe_admin_active_poll_id"); } catch (e) {}
    var pollId = adminOverrideId || widget.getAttribute("data-weekly-poll-id") || currentInfo.id;
    var storageKey = "gcloudcafe_weekly_poll_" + pollId;

    // Load active poll data from embedded JSON or fallback
    var pollData = null;
    var dataScript = document.getElementById("weekly-poll-active-data");
    if (dataScript && dataScript.textContent) {
      try {
        pollData = JSON.parse(dataScript.textContent);
      } catch (e) {
        console.warn("Failed to parse weekly-poll-active-data script:", e);
      }
    }

    if (!pollData) {
      // Fallback baseline for week 39
      pollData = {
        id: pollId,
        weekNumber: 39,
        year: 2026,
        category: "AI & Developer Workflows",
        topic: "Future of Software Engineering",
        question: "By 2027, what will software engineers spend most of their time doing?",
        context: "As AI tools evolve from simple code autocomplete to autonomous agents, how will everyday engineering work transform?",
        options: [
          { id: "reviewing-testing-ai-code", text: "Reviewing & testing AI-generated code", description: "Reading AI pull requests, validating edge cases, and catching subtle hallucinations", votes: 0 },
          { id: "system-design-architecture", text: "System design & architecture", description: "Designing data schemas, APIs, and writing precise specifications for AI agents to build", votes: 0 },
          { id: "writing-core-code-manually", text: "Writing core code by hand", description: "Crafting mission-critical business logic where human accuracy cannot be compromised", votes: 0 },
          { id: "debugging-production-fires", text: "Debugging production fires & outages", description: "Tracking down complex incidents, performance bottlenecks, and multi-service edge cases", votes: 0 }
        ],
        otherOption: { id: "other", text: "Other / Different perspective", description: "Hold a different perspective for how developer workflows will evolve", votes: 0 }
      };
    }

    var config = window.SUPABASE_CONFIG || {
      url: "https://axiijcsxtiukloarbfor.supabase.co",
      anonKey: "sb_publishable_cRcwg02R3nXTykDrxalL6w_-kc9Wesc"
    };

    var tallyKey = "weekly_poll_tallies_" + pollData.id;
    var providerPrefix = "wp_" + pollData.id + "_";

    // Retrieve and sync vote tallies so reloads reflect votes accurately
    function getStoredTallies() {
      var map = {};
      pollData.options.forEach(function (opt) {
        map[opt.id] = opt.votes || 0;
      });
      if (pollData.otherOption) {
        map[pollData.otherOption.id] = pollData.otherOption.votes || 0;
      }
      try {
        var raw = localStorage.getItem(tallyKey);
        if (raw) {
          var parsed = JSON.parse(raw);
          Object.keys(parsed).forEach(function (k) {
            map[k] = parsed[k];
          });
        }
      } catch (e) {}
      return map;
    }

    function saveTallies(tallies) {
      try {
        localStorage.setItem(tallyKey, JSON.stringify(tallies));
      } catch (e) {}
    }

    function applyTallies(userVote) {
      var tallies = getStoredTallies();
      if (userVote && userVote.optionId) {
        if (!tallies[userVote.optionId] || tallies[userVote.optionId] === 0) {
          tallies[userVote.optionId] = (tallies[userVote.optionId] || 0) + 1;
          saveTallies(tallies);
        }
      }
      pollData.options.forEach(function (opt) {
        opt.votes = tallies[opt.id] || 0;
      });
      if (pollData.otherOption) {
        pollData.otherOption.votes = tallies[pollData.otherOption.id] || 0;
      }
    }

    // Fetch remote accumulated votes from Supabase across all sessions
    function fetchRemoteWeeklyPollVotes() {
      if (!config || !config.url || !config.anonKey) return;
      var queryUrl = config.url + "/rest/v1/cloud_provider_polls?provider=like." + encodeURIComponent(providerPrefix) + "*&select=*";
      fetch(queryUrl, {
        headers: {
          "apikey": config.anonKey,
          "Authorization": "Bearer " + config.anonKey,
          "Cache-Control": "no-cache",
          "Pragma": "no-cache"
        }
      })
      .then(function (res) { return res.json(); })
      .then(function (rows) {
        if (Array.isArray(rows) && rows.length > 0) {
          var remoteTallies = {};
          rows.forEach(function (r) {
            if (r.provider && r.provider.indexOf(providerPrefix) === 0) {
              var optId = r.provider.slice(providerPrefix.length);
              remoteTallies[optId] = r.votes || 0;
            }
          });

          var localTallies = getStoredTallies();
          var mergedTallies = {};
          pollData.options.forEach(function (opt) {
            mergedTallies[opt.id] = Math.max(localTallies[opt.id] || 0, remoteTallies[opt.id] || 0);
          });
          if (pollData.otherOption) {
            mergedTallies[pollData.otherOption.id] = Math.max(localTallies[pollData.otherOption.id] || 0, remoteTallies[pollData.otherOption.id] || 0);
          }
          saveTallies(mergedTallies);

          var userVote = getSavedUserVote();
          applyTallies(userVote);
          if (userVote) {
            renderResultsState(userVote);
          }
        }
      })
      .catch(function (err) {
        console.warn("Weekly poll remote sync fetch warning:", err);
      });
    }

    // Sync individual vote atomically to Supabase for global cross-session accumulation
    function syncVoteToSupabase(optionId) {
      if (!config || !config.url || !config.anonKey) return;
      var targetProvider = providerPrefix + optionId;

      fetch(config.url + "/rest/v1/cloud_provider_polls?provider=eq." + encodeURIComponent(targetProvider) + "&select=*", {
        headers: {
          "apikey": config.anonKey,
          "Authorization": "Bearer " + config.anonKey,
          "Cache-Control": "no-cache"
        }
      })
      .then(function (res) { return res.json(); })
      .then(function (rows) {
        if (Array.isArray(rows) && rows.length > 0) {
          var current = rows[0];
          var newVotes = (current.votes || 0) + 1;
          var newToday = (current.today_votes || 0) + 1;
          return fetch(config.url + "/rest/v1/cloud_provider_polls?provider=eq." + encodeURIComponent(targetProvider), {
            method: "PATCH",
            headers: {
              "apikey": config.anonKey,
              "Authorization": "Bearer " + config.anonKey,
              "Content-Type": "application/json",
              "Prefer": "return=representation"
            },
            body: JSON.stringify({
              votes: newVotes,
              today_votes: newToday,
              updated_at: new Date().toISOString()
            })
          });
        } else {
          return fetch(config.url + "/rest/v1/cloud_provider_polls", {
            method: "POST",
            headers: {
              "apikey": config.anonKey,
              "Authorization": "Bearer " + config.anonKey,
              "Content-Type": "application/json",
              "Prefer": "return=representation"
            },
            body: JSON.stringify({
              provider: targetProvider,
              votes: 1,
              today_votes: 1,
              updated_at: new Date().toISOString()
            })
          });
        }
      })
      .then(function () {
        setTimeout(fetchRemoteWeeklyPollVotes, 300);
      })
      .catch(function (err) {
        console.warn("Weekly poll vote sync error:", err);
      });
    }

    // Check user vote in localStorage
    function getSavedUserVote() {
      try {
        var raw = localStorage.getItem(storageKey);
        if (!raw) return null;
        return JSON.parse(raw);
      } catch (e) {
        return null;
      }
    }

    // Render interactive voting state
    function renderVotingState() {
      var statusLabel = widget.querySelector("[data-weekly-poll-status-label]");
      if (statusLabel) statusLabel.textContent = "Active";
      var optionsHtml = '';
      pollData.options.forEach(function (opt) {
        optionsHtml += '<div class="poll-option-card p-3.5 sm:p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 hover:border-red-500/50 hover:bg-red-500/[0.02] transition-all cursor-pointer group flex items-start justify-between gap-3" data-option-id="' + opt.id + '" role="button" tabindex="0" aria-label="Vote for ' + escapeHtml(opt.text) + '">' +
          '<div class="flex items-start gap-3 flex-grow">' +
            '<span class="poll-radio-indicator w-4 h-4 rounded-full border-2 border-slate-400 dark:border-slate-600 group-hover:border-red-500 shrink-0 mt-0.5 transition-colors flex items-center justify-center">' +
              '<span class="w-1.5 h-1.5 rounded-full bg-transparent group-hover:bg-red-500/40"></span>' +
            '</span>' +
            '<div>' +
              '<div class="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">' + escapeHtml(opt.text) + '</div>' +
              '<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-normal">' + escapeHtml(opt.description) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      });

      // Add Option 5: Open-Ended / Alternative Perspective
      if (pollData.otherOption) {
        var other = pollData.otherOption;
        optionsHtml += '<div class="poll-option-card poll-option-other p-3.5 sm:p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-900/20 hover:border-red-500/70 hover:bg-red-500/[0.02] transition-all cursor-pointer group flex items-start justify-between gap-3" data-option-id="other" role="button" tabindex="0" aria-label="' + escapeHtml(other.text) + '">' +
          '<div class="flex items-start gap-3 flex-grow">' +
            '<span class="poll-radio-indicator w-4 h-4 rounded-full border-2 border-slate-400 dark:border-slate-600 group-hover:border-red-500 shrink-0 mt-0.5 transition-colors flex items-center justify-center">' +
              '<span class="w-1.5 h-1.5 rounded-full bg-transparent group-hover:bg-red-500/40"></span>' +
            '</span>' +
            '<div>' +
              '<div class="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors flex items-center gap-1.5">' +
                '<i class="fa-regular fa-compass text-sky-500 text-xs"></i>' +
                '<span>' + escapeHtml(other.text) + '</span>' +
              '</div>' +
              '<div class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-normal">' + escapeHtml(other.description) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      }

      container.innerHTML = optionsHtml;

      // 1-Click voting on ANY option (including "other")
      container.querySelectorAll("[data-option-id]").forEach(function (card) {
        var optId = card.getAttribute("data-option-id");
        card.addEventListener("click", function (e) {
          e.preventDefault();
          castWeeklyVote(optId);
        });

        // Keyboard accessibility
        card.addEventListener("keydown", function (e) {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            castWeeklyVote(optId);
          }
        });
      });
    }

    // Cast vote and immediately show results
    var isSubmittingVote = false;
    var castPredictionVote = function (optId) { return castWeeklyVote(optId); };

    function updateFloatingPollLauncher() {
      var pulseBadge = document.getElementById("floating-poll-pulse-badge");
      var launcherText = document.getElementById("floating-poll-launcher-text");
      if (pulseBadge) pulseBadge.classList.add("hidden");
      if (launcherText) {
        launcherText.textContent = "Weekly Poll · Voted ✓";
        launcherText.classList.add("text-emerald-600", "dark:text-emerald-400");
      }
      try {
        window.dispatchEvent(new CustomEvent("weekly-poll-voted", { detail: { pollId: pollId } }));
      } catch (e) {}
    }

    // Cast vote with gradual, tactile feedback lifecycle
    function castWeeklyVote(optionId) {
      if (isSubmittingVote) return;
      isSubmittingVote = true;

      // Phase 1: Immediate tactile selection feedback on clicked card
      var clickedCard = container.querySelector('[data-option-id="' + optionId + '"]');
      if (clickedCard) {
        clickedCard.classList.add("ring-2", "ring-red-500", "border-red-500", "bg-red-50/90", "dark:bg-red-950/40");
        var radioIndicator = clickedCard.querySelector(".poll-radio-indicator");
        if (radioIndicator) {
          radioIndicator.innerHTML = '<i class="fa-solid fa-circle-check text-[11px] text-sky-500"></i>';
          radioIndicator.classList.remove("border-slate-400", "dark:border-slate-600");
          radioIndicator.classList.add("border-red-500", "bg-red-500/10");
        }
      }

      var allCards = container.querySelectorAll("[data-option-id]");
      allCards.forEach(function (c) {
        c.style.pointerEvents = "none";
        if (c !== clickedCard) {
          c.style.transition = "opacity 0.3s ease, filter 0.3s ease";
          c.style.opacity = "0.35";
          c.style.filter = "grayscale(30%)";
        }
      });

      // Phase 2: Save vote tallies & update launcher badge
      var tallies = getStoredTallies();
      tallies[optionId] = (tallies[optionId] || 0) + 1;
      saveTallies(tallies);

      applyTallies({ optionId: optionId });

      var voteRecord = {
        optionId: optionId,
        timestamp: Date.now()
      };

      try {
        localStorage.setItem(storageKey, JSON.stringify(voteRecord));
      } catch (e) {}

      updateFloatingPollLauncher();

      // Sync vote to Supabase across all sessions in background
      syncVoteToSupabase(optionId);

      // Phase 3: Gradual cross-fade transition into results
      setTimeout(function () {
        container.style.transition = "opacity 0.35s cubic-bezier(0.4, 0, 0.2, 1), transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)";
        container.style.opacity = "0";
        container.style.transform = "translateY(5px)";

        setTimeout(function () {
          renderResultsState(voteRecord, true);
          container.style.opacity = "1";
          container.style.transform = "translateY(0)";
          isSubmittingVote = false;
        }, 360);
      }, 420);
    }

    // Render Results Mode with animated progress bars & high-legibility formatting
    function renderResultsState(userVote, animateGradual) {
      var allOptions = pollData.options.slice();
      if (pollData.otherOption) {
        allOptions.push(pollData.otherOption);
      }

      var totalVotes = allOptions.reduce(function (sum, opt) {
        return sum + (opt.votes || 0);
      }, 0);

      var resultsHtml = '<div class="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800 text-xs font-mono">' +
        '<span class="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">' +
          '<i class="fa-solid fa-chart-simple text-sky-500 text-xs"></i> Results' +
        '</span>' +
        '<span class="inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">' +
          '<i class="fa-solid fa-circle-check text-[10px]"></i> Live Breakdown' +
        '</span>' +
      '</div>';
      allOptions.forEach(function (opt) {
        var votes = opt.votes || 0;
        var percent = totalVotes > 0 ? ((votes / totalVotes) * 100).toFixed(1) : "0.0";
        var isUserChoice = userVote && userVote.optionId === opt.id;

        var cardBorderClass = isUserChoice
          ? "border-sky-500/80 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500/30 shadow-xs"
          : "border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40";

        var barBg = isUserChoice
          ? "linear-gradient(90deg, #0284c7, #38bdf8)"
          : (votes > 0 ? "linear-gradient(90deg, #64748b, #475569)" : "transparent");

        resultsHtml += '<div class="poll-result-card p-3 sm:p-3.5 rounded-xl border ' + cardBorderClass + ' transition-all">' +
          '<div class="flex items-start justify-between gap-3 mb-1.5">' +
            '<div class="min-w-0 flex-grow pr-1 space-y-1">' +
              '<div class="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">' +
                (opt.id === "other" ? '<i class="fa-regular fa-compass text-sky-500 mr-1.5 text-xs"></i>' : '') +
                escapeHtml(opt.text) +
              '</div>' +
              (isUserChoice ? '<div><span class="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20"><i class="fa-solid fa-check text-[9px]"></i> Your Choice</span></div>' : '') +
            '</div>' +
            '<span class="poll-percent-label text-xs sm:text-sm font-mono font-black text-sky-600 dark:text-sky-400 shrink-0 pt-0.5" data-target-percent="' + percent + '">' + (animateGradual ? '0.0%' : percent + '%') + '</span>' +
          '</div>' +
          '<div class="w-full rounded-full my-2 overflow-hidden bg-slate-200/80 dark:bg-slate-800" style="height: 7px;">' +
            '<div class="poll-progress-bar rounded-full" style="width: 0%; height: 100%; background: ' + barBg + '; transition: width 1.2s cubic-bezier(0.16, 1, 0.3, 1);" data-target-width="' + percent + '%"></div>' +
          '</div>' +
          (opt.description ? '<div class="text-[11px] sm:text-xs text-slate-600 dark:text-slate-400 leading-relaxed break-words mt-1">' + escapeHtml(opt.description) + '</div>' : '') +
        '</div>';
      });

      container.innerHTML = resultsHtml;

      // Phase 4: Gradual progress bar animation & numerical count-up
      setTimeout(function () {
        container.querySelectorAll(".poll-progress-bar").forEach(function (bar) {
          var target = bar.getAttribute("data-target-width");
          if (target) {
            bar.style.width = target;
          }
        });
      }, 50);

      if (animateGradual) {
        var duration = 1100;
        var startTs = null;
        var labelElements = [];
        container.querySelectorAll(".poll-percent-label").forEach(function (el) {
          var val = parseFloat(el.getAttribute("data-target-percent") || "0");
          labelElements.push({ el: el, target: val });
        });

        function stepNumber(timestamp) {
          if (!startTs) startTs = timestamp;
          var elapsed = timestamp - startTs;
          var progress = Math.min(elapsed / duration, 1);
          var ease = 1 - Math.pow(1 - progress, 3);

          labelElements.forEach(function (item) {
            var curr = (item.target * ease).toFixed(1);
            item.el.textContent = curr + "%";
          });

          if (progress < 1) {
            requestAnimationFrame(stepNumber);
          } else {
            labelElements.forEach(function (item) {
              item.el.textContent = item.target.toFixed(1) + "%";
            });
          }
        }
        requestAnimationFrame(stepNumber);
      }
    }
    // Live countdown to next weekly question (Resets Sunday 00:00 UTC)
    function startNextQuestionCountdown() {
      function updateCountdown() {
        var now = new Date();
        var target = new Date(now.getTime());
        var day = now.getUTCDay();
        var daysUntilSunday = (7 - day) % 7;
        if (daysUntilSunday === 0 && (now.getUTCHours() > 0 || now.getUTCMinutes() > 0 || now.getUTCSeconds() > 0)) {
          daysUntilSunday = 7;
        }
        target.setUTCDate(now.getUTCDate() + daysUntilSunday);
        target.setUTCHours(0, 0, 0, 0);

        var diff = target.getTime() - now.getTime();
        var text = "";
        if (diff <= 0) {
          text = "Dropping soon!";
        } else {
          var d = Math.floor(diff / (1000 * 60 * 60 * 24));
          var h = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
          var m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
          var s = Math.floor((diff % (1000 * 60)) / 1000);

          var pad = function (n) { return n < 10 ? "0" + n : n; };
          text = d > 0 ? (d + "d " + pad(h) + "h " + pad(m) + "m") : (pad(h) + "h " + pad(m) + "m " + pad(s) + "s");
        }

        var headerEl = document.getElementById("weekly-poll-countdown-timer");
        if (headerEl) headerEl.textContent = text;

        var footerEl = document.getElementById("weekly-poll-footer-timer");
        if (footerEl) footerEl.textContent = text;

        var adminEl = document.getElementById("admin-polls-countdown");
        if (adminEl) adminEl.textContent = "Next in: " + text;
      }

      updateCountdown();
      setInterval(function () {
        if (document.hidden) return;
        updateCountdown();
      }, 1000);
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden) updateCountdown();
      });
    }

    // Initialize: check if user already voted. He CANNOT view results before answering!
    var existingVote = getSavedUserVote();
    if (existingVote) {
      applyTallies(existingVote);
      renderResultsState(existingVote, false);
      updateFloatingPollLauncher();
    } else {
      applyTallies(null);
      renderVotingState();
    }

    fetchRemoteWeeklyPollVotes();
    setInterval(function () {
      if (document.hidden) return;
      fetchRemoteWeeklyPollVotes();
    }, 15000);

    startNextQuestionCountdown();
  }


  /* ── Cloud Pulse Real-Time Multi-Filter & Search Engine ── */
  var pulseFilterEngine = {
    matchesProvider: function (pulse, provider) {
      if (!provider || provider === "all") return true;
      var p = pulse || {};
      var corpus = ((p.title || "") + " " + (p.content || "") + " " + (Array.isArray(p.tags) ? p.tags.join(" ") : "") + " " + (p.link_url || "")).toLowerCase();
      var target = String(provider).toLowerCase();

      if (target === "gcp" || target === "google") {
        return corpus.includes("google") || corpus.includes("gcp") || corpus.includes("bigquery") || corpus.includes("vertex") || corpus.includes("spanner") || corpus.includes("gke");
      }
      if (target === "aws" || target === "amazon") {
        return corpus.includes("aws") || corpus.includes("amazon") || corpus.includes("lambda") || corpus.includes("bedrock") || corpus.includes("eks") || corpus.includes("s3") || corpus.includes("kms");
      }
      if (target === "azure" || target === "microsoft") {
        return corpus.includes("azure") || corpus.includes("microsoft") || corpus.includes("openai");
      }
      if (target === "openshift" || target === "redhat" || target === "red hat") {
        return corpus.includes("openshift") || corpus.includes("redhat") || corpus.includes("red hat") || corpus.includes("rosa") || corpus.includes("odc") || corpus.includes("rhacs");
      }
      return corpus.includes(target);
    },

    matchesDomain: function (pulse, domain) {
      if (!domain || domain === "all") return true;
      var p = pulse || {};
      var corpus = ((p.title || "") + " " + (p.content || "") + " " + (Array.isArray(p.tags) ? p.tags.join(" ") : "") + " " + (p.content || "")).toLowerCase();
      var target = String(domain).toLowerCase();

      if (target === "kubernetes") {
        return corpus.includes("k8s") || corpus.includes("kube") || corpus.includes("cncf") || corpus.includes("gateway") || corpus.includes("ingress") || corpus.includes("pod") || corpus.includes("helm") || corpus.includes("eks") || corpus.includes("gke") || corpus.includes("openshift");
      }
      if (target === "devops") {
        return corpus.includes("devops") || corpus.includes("ci/cd") || corpus.includes("gitops") || corpus.includes("terraform") || corpus.includes("ansible") || corpus.includes("pipeline") || corpus.includes("automation");
      }
      if (target === "security") {
        return corpus.includes("security") || corpus.includes("tls") || corpus.includes("cve") || corpus.includes("cert") || corpus.includes("vulnerability") || corpus.includes("auth") || corpus.includes("iam") || corpus.includes("zero-trust") || corpus.includes("kms") || corpus.includes("encryption");
      }
      if (target === "ai") {
        var tags = Array.isArray(p.tags) ? p.tags.map(function(t){ return String(t).toLowerCase(); }) : [];
        if (tags.includes("ai") || tags.includes("genai") || tags.includes("llm")) return true;
        return /\b(ai|llm|genai|gpt|gemini|claude|bedrock|embeddings|rag|openai)\b/i.test(corpus);
      }
      if (target === "databases") {
        return corpus.includes("database") || corpus.includes("db") || corpus.includes("sql") || corpus.includes("spanner") || corpus.includes("bigquery") || corpus.includes("dynamodb") || corpus.includes("aurora") || corpus.includes("postgres") || corpus.includes("storage");
      }
      return corpus.includes(target);
    },

    matchesSearch: function (pulse, query) {
      if (!query || query.trim().length === 0) return true;
      var p = pulse || {};
      var corpus = ((p.title || "") + " " + (p.content || "") + " " + (Array.isArray(p.tags) ? p.tags.join(" ") : "") + " " + (p.link_url || "")).toLowerCase();
      var q = String(query).trim().toLowerCase();
      return corpus.includes(q);
    },

    filterPulses: function (pulses, options) {
      var opts = options || {};
      var provider = opts.provider || "all";
      var domain = opts.domain || "all";
      var query = opts.searchQuery || "";
      var sortBy = opts.sortBy || "recent";

      var self = this;
      var filtered = (pulses || []).filter(function (pulse) {
        return (
          self.matchesProvider(pulse, provider) &&
          self.matchesDomain(pulse, domain) &&
          self.matchesSearch(pulse, query)
        );
      });

      return filtered.slice().sort(function (a, b) {
        if (sortBy === "recent") {
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        }
        var weightA = typeof getPulseImpactScore === "function" ? getPulseImpactScore(a) : (typeof a.score === "number" ? a.score : ((a.upvotes || 0) - (a.downvotes || 0)));
        var weightB = typeof getPulseImpactScore === "function" ? getPulseImpactScore(b) : (typeof b.score === "number" ? b.score : ((b.upvotes || 0) - (b.downvotes || 0)));
        if (weightB !== weightA) return weightB - weightA;
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      });
    },

    parseUrlState: function (searchString) {
      var search = searchString || (typeof window !== "undefined" && window.location ? window.location.search : "");
      var params = new URLSearchParams(search);
      return {
        provider: params.get("provider") || "all",
        domain: params.get("topic") || params.get("domain") || "all",
        searchQuery: params.get("q") || params.get("search") || "",
        sortBy: params.get("sort") === "trending" ? "trending" : "recent"
      };
    },

    buildQueryString: function (state) {
      var s = state || {};
      var params = new URLSearchParams();
      if (s.provider && s.provider !== "all") params.set("provider", s.provider);
      if (s.domain && s.domain !== "all") params.set("topic", s.domain);
      if (s.searchQuery && s.searchQuery.trim().length > 0) params.set("q", s.searchQuery.trim());
      if (s.sortBy && s.sortBy !== "recent") params.set("sort", s.sortBy);

      var str = params.toString();
      return str.length > 0 ? "?" + str : "";
    }
  };

  if (typeof window !== "undefined") {
    window.gcloudcafePulseFilter = pulseFilterEngine;
  }

  /* ── Interactive Cloud Decision Calculator & Comparison Engine ── */
  var calculatorEngine = {
    calculateStorageTier: function (options) {
      var opts = options || {};
      var rawVol = parseFloat(opts.volumeGb);
      var volumeGb = isNaN(rawVol) || rawVol < 0 ? 0 : rawVol;
      var accessFreq = opts.accessFrequency || "daily";
      var retrievalPct = typeof opts.retrievalPercent === "number" ? opts.retrievalPercent : 20;
      if (retrievalPct < 0) retrievalPct = 0;
      if (retrievalPct > 100) retrievalPct = 100;

      // Cloud Storage Official Rates ($/GB/month)
      var tiers = {
        Standard: { atRest: 0.020, retrieval: 0.00, minDays: 0 },
        Nearline: { atRest: 0.010, retrieval: 0.01, minDays: 30 },
        Coldline: { atRest: 0.004, retrieval: 0.02, minDays: 90 },
        Archive:  { atRest: 0.0012, retrieval: 0.05, minDays: 365 }
      };

      var costs = {};
      var retrievedGb = volumeGb * (retrievalPct / 100);

      Object.keys(tiers).forEach(function (name) {
        var t = tiers[name];
        var sCost = volumeGb * t.atRest;
        var rCost = retrievedGb * t.retrieval;
        var total = sCost + rCost;
        costs[name] = {
          storageCost: parseFloat(sCost.toFixed(2)),
          retrievalCost: parseFloat(rCost.toFixed(2)),
          totalCost: parseFloat(total.toFixed(2)),
          minDays: t.minDays
        };
      });

      var recommended = "Standard";
      var matchPct = 95;
      var reason = "";
      var caveats = "";
      var runnerUp = "Nearline";

      if (accessFreq === "daily") {
        recommended = "Standard";
        matchPct = 98;
        reason = "Standard storage is optimal for actively queried or streaming datasets with zero retrieval charges and no minimum retention commitment.";
        caveats = "At-rest storage is $0.020/GB/mo. For data accessed less than once a month, consider lifecycle rules to transition to Nearline.";
        runnerUp = "Nearline";
      } else if (accessFreq === "monthly") {
        recommended = "Nearline";
        matchPct = 96;
        reason = "Nearline halves at-rest storage costs to $0.010/GB/mo while retaining fast millisecond time-to-first-byte for data accessed ~once a month.";
        caveats = "Enforces a 30-day minimum storage duration. Deleting or overwriting before 30 days incurs an early-deletion fee.";
        runnerUp = costs.Standard.totalCost < costs.Nearline.totalCost ? "Standard" : "Coldline";
      } else if (accessFreq === "quarterly") {
        recommended = "Coldline";
        matchPct = 94;
        reason = "Coldline cuts storage costs by 80% to $0.004/GB/mo, making it ideal for quarterly reporting, backups, and secondary replicas.";
        caveats = "Enforces a 90-day minimum storage duration with $0.02/GB data retrieval fees. Unplanned bulk reads can erase monthly savings.";
        runnerUp = "Nearline";
      } else if (accessFreq === "rare") {
        recommended = "Archive";
        matchPct = 99;
        reason = "Archive storage delivers rock-bottom storage pricing at $0.0012/GB/mo ($1.20/TB/mo) for compliance, cold backups, and long-term disaster recovery.";
        caveats = "Requires a 365-day minimum storage commitment and has a $0.05/GB retrieval charge. Recommended strictly for rarely touched data.";
        runnerUp = "Coldline";
      }

      return {
        recommendedTier: recommended,
        matchPercent: matchPct,
        reason: reason,
        caveats: caveats,
        runnerUp: runnerUp,
        costs: costs
      };
    },

    calculateDatabase: function (options) {
      var opts = options || {};
      var workload = opts.workloadType || "oltp-relational";
      var scale = opts.scale || "small";
      var latency = opts.latency || "single-digit-ms";

      if (workload === "olap-analytics" || latency === "seconds-olap") {
        return {
          recommendedEngine: "BigQuery",
          matchPercent: 98,
          primaryStrength: "Serverless enterprise analytical data warehouse capable of scanning petabytes in seconds with ANSI SQL, Gemini data insights, and built-in ML.",
          tradeOffs: "Not designed for single-row transactional point lookups (OLTP); slot reservation or on-demand query pricing applies.",
          runnerUp: "Cloud Spanner"
        };
      }

      if (workload === "global-distributed" || (workload === "oltp-relational" && scale === "massive")) {
        return {
          recommendedEngine: "Cloud Spanner",
          matchPercent: 99,
          primaryStrength: "Unlimited horizontal write scaling with synchronous multi-region ACID transactions, TrueTime hardware clocks, and 99.999% SLA.",
          tradeOffs: "Higher base cost than Cloud SQL; requires schema indexing and primary key interleaving to avoid hot spots.",
          runnerUp: "Cloud SQL"
        };
      }

      if (workload === "nosql-kv") {
        return {
          recommendedEngine: "Cloud Bigtable",
          matchPercent: 97,
          primaryStrength: "Ultra-low sub-10ms read/write latency at millions of QPS for time-series, AdTech, telemetry, and IoT ingestion.",
          tradeOffs: "No secondary indexes or multi-row ACID transactions; requires dedicated nodes with a minimum cluster size.",
          runnerUp: "Firestore"
        };
      }

      if (workload === "document") {
        return {
          recommendedEngine: "Firestore",
          matchPercent: 96,
          primaryStrength: "Flexible hierarchical JSON document model with real-time WebSocket listeners, automatic offline mobile sync, and automatic multi-region replication.",
          tradeOffs: "Billed per document read/write/delete operation; continuous massive write streams are better suited for Bigtable.",
          runnerUp: "Cloud Bigtable"
        };
      }

      // Default OLTP relational
      return {
        recommendedEngine: "Cloud SQL",
        matchPercent: 95,
        primaryStrength: "Fully managed PostgreSQL, MySQL, and SQL Server with seamless read replica scaling, automated backups, and 99.95% HA.",
        tradeOffs: "Vertical scaling limit per single primary node (up to 30TB storage); for multi-region horizontal ACID scale, upgrade to Cloud Spanner.",
        runnerUp: "Cloud Spanner"
      };
    },

    calculateCompute: function (options) {
      var opts = options || {};
      var nature = opts.workloadNature || "stateless-container";
      var ops = opts.opsModel || "zero-ops";

      if (nature === "stateless-container" || ops === "zero-ops") {
        return {
          recommendedPlatform: "Cloud Run",
          matchPercent: 98,
          primaryStrength: "Fully managed serverless container runtime that scales automatically from zero to thousands of instances in seconds with per-millisecond billing.",
          tradeOffs: "Request timeout limit (up to 60 minutes); not designed for kernel-level OS modifications or bare-metal custom drivers.",
          runnerUp: "Google Kubernetes Engine (GKE)"
        };
      }

      if (nature === "complex-orchestration" || ops === "managed-k8s") {
        return {
          recommendedPlatform: "Google Kubernetes Engine (GKE)",
          matchPercent: 96,
          primaryStrength: "Production-grade Kubernetes with GKE Autopilot, multi-cluster service mesh, GPU nodepools, and custom ingress controllers.",
          tradeOffs: "Requires Kubernetes mastery and ongoing cluster lifecycle maintenance.",
          runnerUp: "Cloud Run"
        };
      }

      if (nature === "event-handler") {
        return {
          recommendedPlatform: "Cloud Functions (2nd Gen)",
          matchPercent: 95,
          primaryStrength: "Single-purpose event handlers triggered directly from Eventarc, Pub/Sub, or Cloud Storage with zero server management.",
          tradeOffs: "Cold starts can introduce latency for infrequently invoked functions; shared environment limits.",
          runnerUp: "Cloud Run"
        };
      }

      return {
        recommendedPlatform: "Compute Engine",
        matchPercent: 94,
        primaryStrength: "Unrestricted root-level access to Linux and Windows virtual machines, custom vCPU/RAM ratios, GPUs, and persistent local SSDs.",
        tradeOffs: "Full operational responsibility for OS patching, kernel upgrades, disk expansion, and auto-scaling health checks.",
        runnerUp: "Google Kubernetes Engine (GKE)"
      };
    }
  };

  if (typeof window !== "undefined") {
    window.gcloudcafeCalculator = calculatorEngine;
  }

  function initCloudDecisionCalculators() {
    var widgets = document.querySelectorAll("[data-cloud-calculator]");
    if (!widgets.length) return;

    widgets.forEach(function (widget) {
      var activePreset = widget.getAttribute("data-active-preset") || "storage-tier";
      var presetTabs = widget.querySelectorAll("[data-calc-preset-tab]");
      var inputPanels = widget.querySelectorAll("[data-calc-inputs]");

      // Storage elements
      var volSlider = widget.querySelector("[data-calc-storage-volume]");
      var volLabel = widget.querySelector("[data-calc-storage-volume-label]");
      var retSlider = widget.querySelector("[data-calc-storage-retrieval]");
      var retLabel = widget.querySelector("[data-calc-storage-retrieval-label]");
      var costMatrix = widget.querySelector("[data-calc-cost-matrix]");

      // Output elements
      var titleEl = widget.querySelector("[data-calc-result-title]");
      var matchEl = widget.querySelector("[data-calc-result-match]");
      var reasonEl = widget.querySelector("[data-calc-result-reason]");
      var caveatsEl = widget.querySelector("[data-calc-result-caveats]");
      var runnerUpEl = widget.querySelector("[data-calc-result-runnerup]");

      function formatStorageLabel(gb) {
        if (gb >= 1000) {
          return Number(gb).toLocaleString() + " GB (" + (gb / 1000).toFixed(1) + " TB)";
        }
        return Number(gb).toLocaleString() + " GB";
      }

      function updateCalculator() {
        if (activePreset === "storage-tier") {
          if (costMatrix) costMatrix.classList.remove("hidden");

          var vol = parseFloat(volSlider ? volSlider.value : 5000);
          var ret = parseFloat(retSlider ? retSlider.value : 20);
          var freqChecked = widget.querySelector("input[name$='-freq']:checked");
          var freq = freqChecked ? freqChecked.value : "daily";

          if (volLabel) volLabel.textContent = formatStorageLabel(vol);
          if (retLabel) retLabel.textContent = ret + "%";

          var res = calculatorEngine.calculateStorageTier({
            volumeGb: vol,
            accessFrequency: freq,
            retrievalPercent: ret
          });

          if (titleEl) titleEl.textContent = "Cloud Storage " + res.recommendedTier;
          if (matchEl) matchEl.textContent = res.matchPercent + "% Match";
          if (reasonEl) reasonEl.textContent = res.reason;
          if (caveatsEl) caveatsEl.textContent = res.caveats;
          if (runnerUpEl) runnerUpEl.textContent = "Cloud Storage " + res.runnerUp;

          // Update cost cards
          var tiers = ["Standard", "Nearline", "Coldline", "Archive"];
          tiers.forEach(function (tierName) {
            var costEl = widget.querySelector("[data-calc-tier-cost='" + tierName + "']");
            var cardEl = widget.querySelector("[data-calc-tier-card='" + tierName + "']");
            if (costEl && res.costs[tierName]) {
              costEl.textContent = "$" + res.costs[tierName].totalCost.toFixed(2) + "/mo";
            }
            if (cardEl) {
              if (tierName === res.recommendedTier) {
                cardEl.className = "p-2 rounded-lg border-2 border-red-500 bg-red-50/70 dark:bg-red-950/40 shadow-xs font-bold text-slate-900 dark:text-white";
              } else {
                cardEl.className = "p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50";
              }
            }
          });

        } else if (activePreset === "database-selection") {
          if (costMatrix) costMatrix.classList.add("hidden");

          var workloadChecked = widget.querySelector("input[name$='-db-workload']:checked");
          var scaleChecked = widget.querySelector("input[name$='-db-scale']:checked");
          var workload = workloadChecked ? workloadChecked.value : "oltp-relational";
          var scale = scaleChecked ? scaleChecked.value : "small";

          var dbRes = calculatorEngine.calculateDatabase({
            workloadType: workload,
            scale: scale
          });

          if (titleEl) titleEl.textContent = dbRes.recommendedEngine;
          if (matchEl) matchEl.textContent = dbRes.matchPercent + "% Match";
          if (reasonEl) reasonEl.textContent = dbRes.primaryStrength;
          if (caveatsEl) caveatsEl.textContent = dbRes.tradeOffs;
          if (runnerUpEl) runnerUpEl.textContent = dbRes.runnerUp;

        } else if (activePreset === "compute-selection") {
          if (costMatrix) costMatrix.classList.add("hidden");

          var natureChecked = widget.querySelector("input[name$='-compute-nature']:checked");
          var opsChecked = widget.querySelector("input[name$='-compute-ops']:checked");
          var nature = natureChecked ? natureChecked.value : "stateless-container";
          var ops = opsChecked ? opsChecked.value : "zero-ops";

          var computeRes = calculatorEngine.calculateCompute({
            workloadNature: nature,
            opsModel: ops
          });

          if (titleEl) titleEl.textContent = computeRes.recommendedPlatform;
          if (matchEl) matchEl.textContent = computeRes.matchPercent + "% Match";
          if (reasonEl) reasonEl.textContent = computeRes.primaryStrength;
          if (caveatsEl) caveatsEl.textContent = computeRes.tradeOffs;
          if (runnerUpEl) runnerUpEl.textContent = computeRes.runnerUp;
        }
      }

      // Wire preset switcher tabs
      presetTabs.forEach(function (tab) {
        tab.addEventListener("click", function () {
          var targetPreset = tab.getAttribute("data-calc-preset-tab");
          if (!targetPreset) return;
          activePreset = targetPreset;
          widget.setAttribute("data-active-preset", targetPreset);

          presetTabs.forEach(function (t) {
            if (t.getAttribute("data-calc-preset-tab") === targetPreset) {
              t.className = "calc-preset-tab px-3 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs font-bold";
            } else {
              t.className = "calc-preset-tab px-3 py-1.5 rounded-lg transition-all cursor-pointer whitespace-nowrap text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white";
            }
          });

          inputPanels.forEach(function (panel) {
            if (panel.getAttribute("data-calc-inputs") === targetPreset) {
              panel.classList.remove("hidden");
            } else {
              panel.classList.add("hidden");
            }
          });

          updateCalculator();
        });
      });

      // Wire inputs
      if (volSlider) volSlider.addEventListener("input", updateCalculator);
      if (retSlider) retSlider.addEventListener("input", updateCalculator);
      widget.querySelectorAll("input[type='radio']").forEach(function (radio) {
        radio.addEventListener("change", updateCalculator);
      });

      // Initial run
      updateCalculator();
    });
  }

  calculatorEngine.init = initCloudDecisionCalculators;


  /* ── Reader Personalization: Bookmarks & "Save for Later" Drawer ── */
  var BOOKMARKS_STORAGE_KEY = "gcloudcafe_saved_bookmarks";

  function getSafeStorage(storageOverride) {
    if (storageOverride) return storageOverride;
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage;
      }
    } catch (e) {}
    return null;
  }

  function normalizeUrl(url) {
    if (!url) return "";
    var clean = String(url).trim().split("?")[0].split("#")[0];
    if (clean.length > 1 && clean.endsWith("/")) {
      return clean.slice(0, -1);
    }
    return clean;
  }

  var bookmarksStore = {
    getBookmarks: function (storageOverride) {
      var storage = getSafeStorage(storageOverride);
      if (!storage) return [];
      try {
        var raw = storage.getItem(BOOKMARKS_STORAGE_KEY);
        if (!raw) return [];
        var parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed;
      } catch (e) {
        return [];
      }
    },

    isArticleBookmarked: function (url, storageOverride) {
      if (!url) return false;
      var bookmarks = bookmarksStore.getBookmarks(storageOverride);
      var target = normalizeUrl(url);
      return bookmarks.some(function (b) {
        return normalizeUrl(b.url) === target;
      });
    },

    toggleBookmark: function (article, storageOverride) {
      if (!article || !article.url) {
        return { isSaved: false, bookmarks: [], count: 0 };
      }
      var storage = getSafeStorage(storageOverride);
      var bookmarks = bookmarksStore.getBookmarks(storageOverride);
      var target = normalizeUrl(article.url);
      var existingIndex = bookmarks.findIndex(function (b) {
        return normalizeUrl(b.url) === target;
      });

      var isSaved = false;
      if (existingIndex > -1) {
        bookmarks.splice(existingIndex, 1);
        isSaved = false;
      } else {
        var sanitizedTitle = escapeHtml(article.title || "Untitled Article");
        var sanitizedCategory = escapeHtml(article.category || "Cloud Engineering");
        var sanitizedReadTime = escapeHtml(article.readTime || "5 min read");
        var cleanUrl = String(article.url || "").trim();

        bookmarks.unshift({
          url: cleanUrl,
          title: sanitizedTitle,
          category: sanitizedCategory,
          readTime: sanitizedReadTime,
          savedAt: Date.now()
        });
        isSaved = true;
      }

      if (storage) {
        try {
          storage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(bookmarks));
        } catch (e) {}
      }

      bookmarksStore.updateBadges(bookmarks.length);
      bookmarksStore.updateToggleButtons();

      return {
        isSaved: isSaved,
        bookmarks: bookmarks,
        count: bookmarks.length
      };
    },

    removeBookmark: function (url, storageOverride) {
      var storage = getSafeStorage(storageOverride);
      var bookmarks = bookmarksStore.getBookmarks(storageOverride);
      var target = normalizeUrl(url);
      var updated = bookmarks.filter(function (b) {
        return normalizeUrl(b.url) !== target;
      });

      if (storage) {
        try {
          storage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(updated));
        } catch (e) {}
      }

      bookmarksStore.updateBadges(updated.length);
      bookmarksStore.updateToggleButtons();
      bookmarksStore.renderDrawerBookmarks(updated, storageOverride);

      return {
        bookmarks: updated,
        count: updated.length
      };
    },

    clearAllBookmarks: function (storageOverride) {
      var storage = getSafeStorage(storageOverride);
      if (storage) {
        try {
          storage.setItem(BOOKMARKS_STORAGE_KEY, "[]");
        } catch (e) {}
      }
      bookmarksStore.updateBadges(0);
      bookmarksStore.updateToggleButtons();
      bookmarksStore.renderDrawerBookmarks([], storageOverride);
      return [];
    },

    updateBadges: function (count) {
      var c = typeof count === "number" ? count : bookmarksStore.getBookmarks().length;
      var badges = document.querySelectorAll("#bookmarks-header-count, [data-bookmarks-badge]");
      badges.forEach(function (badge) {
        badge.textContent = String(c);
        if (c > 0) {
          badge.classList.remove("hidden");
        } else {
          badge.classList.add("hidden");
        }
      });
    },

    updateToggleButtons: function () {
      var buttons = document.querySelectorAll("[data-bookmark-btn]");
      buttons.forEach(function (btn) {
        var url = btn.getAttribute("data-article-url") || (typeof window !== "undefined" && window.location ? window.location.pathname : "");
        var bookmarked = bookmarksStore.isArticleBookmarked(url);
        var icon = btn.querySelector("i");
        var text = btn.querySelector("[data-bookmark-btn-text]");

        if (bookmarked) {
          btn.classList.add("is-bookmarked", "text-sky-500", "dark:text-sky-400");
          btn.setAttribute("aria-pressed", "true");
          btn.setAttribute("title", "Remove from saved bookmarks");
          if (icon) {
            icon.classList.remove("fa-regular");
            icon.classList.add("fa-solid");
          }
          if (text) {
            text.textContent = "Saved";
          }
        } else {
          btn.classList.remove("is-bookmarked", "text-sky-500", "dark:text-sky-400");
          btn.setAttribute("aria-pressed", "false");
          btn.setAttribute("title", "Save for later");
          if (icon) {
            icon.classList.remove("fa-solid");
            icon.classList.add("fa-regular");
          }
          if (text) {
            text.textContent = "Save for later";
          }
        }
      });
    },

    renderDrawerBookmarks: function (bookmarksList, storageOverride) {
      var list = document.getElementById("bookmarks-drawer-list");
      var emptyState = document.getElementById("bookmarks-empty-state");
      var drawerCount = document.getElementById("bookmarks-drawer-count");
      var clearBtn = document.getElementById("bookmarks-clear-all");

      var bookmarks = Array.isArray(bookmarksList)
        ? bookmarksList
        : bookmarksStore.getBookmarks(storageOverride);

      if (drawerCount) {
        drawerCount.textContent = bookmarks.length + (bookmarks.length === 1 ? " article" : " articles");
      }

      if (clearBtn) {
        clearBtn.style.display = bookmarks.length > 0 ? "inline-flex" : "none";
      }

      if (!list || !emptyState) return;

      if (!bookmarks || bookmarks.length === 0) {
        list.innerHTML = "";
        emptyState.classList.remove("hidden");
        return;
      }

      emptyState.classList.add("hidden");
      var html = "";
      bookmarks.forEach(function (b) {
        var cleanUrl = escapeHtml(b.url);
        var cleanTitle = escapeHtml(b.title);
        var cleanCat = escapeHtml(b.category || "Cloud Engineering");
        var cleanTime = escapeHtml(b.readTime || "5 min read");

        html +=
          '<div class="bookmark-item group relative p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 hover:border-sky-500/40 hover:shadow-md transition-all duration-200">' +
            '<div class="flex items-start justify-between gap-3">' +
              '<div class="flex-1 min-w-0">' +
                '<div class="flex items-center gap-2 mb-1.5 flex-wrap">' +
                  '<span class="inline-block text-[11px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400 border border-sky-200/60 dark:border-sky-800/40">' + cleanCat + '</span>' +
                  '<span class="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1"><i class="fa-regular fa-clock text-[10px]"></i>' + cleanTime + '</span>' +
                '</div>' +
                '<a href="' + cleanUrl + '" class="block text-sm font-semibold text-slate-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400 transition-colors line-clamp-2 leading-snug">' +
                  cleanTitle +
                '</a>' +
              '</div>' +
              '<button type="button" data-remove-bookmark="' + cleanUrl + '" class="text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors" title="Remove bookmark" aria-label="Remove ' + cleanTitle + '">' +
                '<i class="fa-solid fa-trash-can text-xs"></i>' +
              '</button>' +
            '</div>' +
          '</div>';
      });

      list.innerHTML = html;

      list.querySelectorAll("[data-remove-bookmark]").forEach(function (btn) {
        btn.addEventListener("click", function (e) {
          e.stopPropagation();
          var url = btn.getAttribute("data-remove-bookmark");
          bookmarksStore.removeBookmark(url, storageOverride);
        });
      });
    }
  };

  if (typeof window !== "undefined") {
    window.gcloudcafeBookmarks = bookmarksStore;
  }

  function initBookmarksSystem() {
    var drawer = document.getElementById("bookmarks-drawer");
    var backdrop = document.getElementById("bookmarks-drawer-backdrop");
    var panel = document.getElementById("bookmarks-drawer-panel");
    var triggers = document.querySelectorAll("[data-bookmarks-drawer-trigger]");
    var closeButtons = document.querySelectorAll("[data-bookmarks-drawer-close]");
    var clearAllBtn = document.getElementById("bookmarks-clear-all");

    function openDrawer() {
      if (!drawer) return;
      bookmarksStore.renderDrawerBookmarks();
      drawer.classList.remove("pointer-events-none", "opacity-0");
      drawer.classList.add("opacity-100");
      if (panel) {
        panel.classList.remove("translate-x-full");
      }
      document.body.classList.add("overflow-hidden");
    }

    function closeDrawer() {
      if (!drawer) return;
      if (panel) {
        panel.classList.add("translate-x-full");
      }
      drawer.classList.remove("opacity-100");
      drawer.classList.add("opacity-0", "pointer-events-none");
      document.body.classList.remove("overflow-hidden");
    }

    triggers.forEach(function (trigger) {
      trigger.addEventListener("click", function (e) {
        e.preventDefault();
        openDrawer();
      });
    });

    closeButtons.forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        closeDrawer();
      });
    });

    if (backdrop) {
      backdrop.addEventListener("click", closeDrawer);
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawer && !drawer.classList.contains("pointer-events-none")) {
        closeDrawer();
      }
    });

    if (clearAllBtn) {
      clearAllBtn.addEventListener("click", function () {
        if (confirm("Are you sure you want to clear all saved articles?")) {
          bookmarksStore.clearAllBookmarks();
        }
      });
    }

    document.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-bookmark-btn]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();

      var article = {
        url: btn.getAttribute("data-article-url") || window.location.pathname,
        title: btn.getAttribute("data-article-title") || document.title,
        category: btn.getAttribute("data-article-category") || "Cloud Engineering",
        readTime: btn.getAttribute("data-article-readtime") || "5 min read"
      };

      bookmarksStore.toggleBookmark(article);
    });

    window.addEventListener("storage", function (e) {
      if (e.key === BOOKMARKS_STORAGE_KEY) {
        bookmarksStore.updateBadges();
        bookmarksStore.updateToggleButtons();
        if (drawer && !drawer.classList.contains("pointer-events-none")) {
          bookmarksStore.renderDrawerBookmarks();
        }
      }
    });

    bookmarksStore.updateBadges();
    bookmarksStore.updateToggleButtons();
  }


  window.__gcloudcafeHelpers = {
    escapeHtml: escapeHtml,
    formatDate: formatDate,
    formatPulseLinkedInPost: formatPulseLinkedInPost,
    isManualApprovedPulse: isManualApprovedPulse
  };

  function initApp() {
    initCloudDecisionCalculators();
    initBookmarksSystem();
    initWeeklyOpinionPollSystem();
    initCommentsSystem();
    initCloudPulseSystem();
    initCloudProviderPollSystem();
    initAuthorProposalSystem();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
})();



  /* ── Modern Developer Terminal Decorator for Code Blocks ── */
  function initDevTerminalBlocks() {
    function escapeHtml(str) {
      if (!str) return '';
      return String(str).replace(/[&<>"']/g, function (s) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s];
      });
    }

    var codeBlocks = document.querySelectorAll('.content pre > code');
    if (!codeBlocks.length) return;

    codeBlocks.forEach(function (codeEl) {
      var pre = codeEl.parentElement;
      if (!pre || pre.closest('.dev-terminal-wrapper') || pre.closest('.code-block-wrapper')) return;

      // Extract language class e.g. language-bash
      var lang = 'terminal';
      var classes = codeEl.className.split(' ');
      for (var i = 0; i < classes.length; i++) {
        if (classes[i].startsWith('language-')) {
          lang = classes[i].replace('language-', '').toUpperCase();
          break;
        }
      }

      var langLower = lang.toLowerCase();
      var isTerminal = langLower.includes('bash') || langLower.includes('sh') || langLower.includes('shell') || langLower.includes('zsh') || langLower.includes('terminal') || langLower.includes('console');
      if (!isTerminal) {
        return; // Only terminal command line blocks receive terminal window chrome
      }

      var wrapper = document.createElement('div');
      wrapper.className = 'dev-terminal-wrapper code-block-wrapper terminal-block-wrapper is-terminal';

      var bar = document.createElement('div');
      bar.className = 'dev-terminal-bar code-block-header terminal-header';
      bar.innerHTML = '<div class="dev-terminal-dots terminal-dots" aria-hidden="true"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></div>' +
                      '<span class="dev-terminal-lang terminal-tag"><i class="fa-solid fa-terminal text-emerald-400 mr-1 text-[11px]"></i> ' + escapeHtml(lang) + '</span>' +
                      '<button class="dev-copy-btn copy-code-btn blog-focus-ring" aria-label="Copy code to clipboard"><i class="fa-regular fa-copy"></i> Copy</button>';

      pre.parentNode.insertBefore(wrapper, pre);
      wrapper.appendChild(bar);
      wrapper.appendChild(pre);

      var copyBtn = bar.querySelector('.dev-copy-btn');
      if (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var codeText = codeEl.innerText || codeEl.textContent;
          navigator.clipboard.writeText(codeText).then(function () {
            copyBtn.innerHTML = '<i class="fa-solid fa-check text-emerald-400"></i> Copied!';
            copyBtn.style.color = '#34d399';
            setTimeout(function () {
              copyBtn.innerHTML = '<i class="fa-regular fa-copy"></i> Copy';
              copyBtn.style.color = '';
            }, 2000);
          });
        });
      }
    });
  }

document.addEventListener('DOMContentLoaded', initDevTerminalBlocks);

  /* ── 15. Homepage Adaptive Series Hub & Scroll-Spy Reading Companion ── */
  function initSidebarSeriesHub() {
    var container = document.getElementById('sidebar-series-hub');
    if (!container) return;

    var defaultSeriesKey = (container.getAttribute('data-default-series') || '').trim();
    var seriesBaseUrl = container.getAttribute('data-series-base-url') || '/series/';
    var labelPart = container.getAttribute('data-label-part') || 'Part';
    var labelOf = container.getAttribute('data-label-of') || 'of';
    var labelInView = container.getAttribute('data-label-in-view') || 'In view · Part';
    var labelUpcoming = container.getAttribute('data-label-upcoming') || 'Next part in this series — upcoming';
    var labelActiveTrack = container.getAttribute('data-label-active-track') || 'Series';
    var labelPreviewTrack = container.getAttribute('data-label-preview-track') || 'Previewing Series';
    var labelMin = container.getAttribute('data-label-min') || 'min';

    var allTrackViews = container.querySelectorAll('.sidebar-track-view[data-track-series-name]');
    var companionCard = document.getElementById('sidebar-companion-card');
    var companionModeLabel = document.getElementById('sidebar-companion-mode-label');
    var seriesContextView = document.getElementById('sidebar-series-context-view');
    var contextPartBadge = document.getElementById('sidebar-context-part-badge');
    var contextReadTime = document.getElementById('sidebar-context-readtime');
    var contextPostTitle = document.getElementById('sidebar-context-post-title');
    var contextSeriesName = document.getElementById('sidebar-context-series-name');
    var companionProgress = document.getElementById('sidebar-companion-progress');
    var companionPlaylist = document.getElementById('sidebar-companion-playlist');
    var companionRoadmapLink = document.getElementById('sidebar-companion-roadmap-link');

    var standaloneView = document.getElementById('sidebar-standalone-view');
    var standaloneTitleLink = document.getElementById('sidebar-standalone-title-link');
    var standaloneReadTime = document.getElementById('sidebar-standalone-readtime');
    var standaloneJumpFlagshipBtn = document.getElementById('sidebar-standalone-jump-flagship-btn');

    var connectorSvg = document.getElementById('series-tracker-connector-svg');
    var connectorGlow = document.getElementById('series-tracker-connector-glow');
    var connectorPath = document.getElementById('series-tracker-connector-path');
    var anchorStartRing = document.getElementById('series-tracker-anchor-start-ring');
    var anchorStart = document.getElementById('series-tracker-anchor-start');
    var anchorEnd = document.getElementById('series-tracker-anchor-end');

    var activeDotClass = 'track-spine-node w-2 h-2 rounded-full shrink-0 transition-all bg-sky-500 ring-4 ring-sky-500/15';
    var idleDotClass = 'track-spine-node w-2 h-2 rounded-full shrink-0 transition-all bg-slate-300 dark:bg-slate-700 group-hover/trackbtn:bg-sky-400';
    var activeTitleClass = 'track-title text-xs leading-snug truncate transition-colors font-bold text-slate-900 dark:text-white';
    var idleTitleClass = 'track-title text-xs leading-snug truncate transition-colors font-medium text-slate-600 dark:text-slate-300 group-hover/trackbtn:text-slate-900 dark:group-hover/trackbtn:text-white';

    var trackMap = {};
    var lastSyncedCard = null;
    var isPreviewMode = false;

    allTrackViews.forEach(function(view) {
      var sName = view.getAttribute('data-track-series-name') || '';
      var sKey = sName.toLowerCase().trim();
      var sSlug = view.getAttribute('data-track-slug') || '';
      var totalParts = parseInt(view.getAttribute('data-total-parts') || '0', 10);
      var playlistItems = view.querySelectorAll('.sidebar-track-item');
      var toggleBtn = view.querySelector('.track-toggle-btn');
      var dotEl = view.querySelector('.track-spine-node');
      var titleEl = view.querySelector('.track-title');
      var partMap = {};

      playlistItems.forEach(function(item) {
        var pNum = parseInt(item.getAttribute('data-track-part'), 10);
        if (pNum) {
          partMap[pNum] = {
            element: item,
            url: item.getAttribute('data-track-url') || item.getAttribute('href'),
            title: item.getAttribute('data-track-title') || (labelPart + ' ' + pNum),
            readTime: item.getAttribute('data-track-readtime') || ''
          };
        }
      });

      trackMap[sKey] = {
        view: view,
        seriesKey: sKey,
        seriesName: sName,
        slug: sSlug,
        totalParts: totalParts,
        toggleBtn: toggleBtn,
        dotEl: dotEl,
        titleEl: titleEl,
        partMap: partMap
      };

      if (toggleBtn) {
        toggleBtn.addEventListener('click', function() {
          isPreviewMode = true;
          activateTrack(sName, 1, { isPreview: true });
          updateSeriesConnectorLine();
        });
      }
    });

    function renderCompanionProgress(totalParts, activePart) {
      if (!companionProgress) return;
      while (companionProgress.firstChild) {
        companionProgress.removeChild(companionProgress.firstChild);
      }
      var count = Math.max(1, totalParts || 1);
      for (var i = 1; i <= count; i++) {
        var seg = document.createElement('span');
        seg.className = 'track-progress-seg' + (i <= activePart ? ' is-filled' : '');
        companionProgress.appendChild(seg);
      }
      if (count === 1) {
        var upcomingSeg = document.createElement('span');
        upcomingSeg.className = 'track-progress-seg';
        companionProgress.appendChild(upcomingSeg);
      }
    }

    function renderCompanionPlaylist(trackInfo, activePart, isPreview) {
      if (!companionPlaylist) return;
      while (companionPlaylist.firstChild) {
        companionPlaylist.removeChild(companionPlaylist.firstChild);
      }

      var partNumbers = Object.keys(trackInfo.partMap)
        .map(function(n) { return parseInt(n, 10); })
        .sort(function(a, b) { return a - b; });

      partNumbers.forEach(function(pNum) {
        var part = trackInfo.partMap[pNum];
        var isCurrent = pNum === activePart;
        var paddedNum = (pNum < 10 ? '0' : '') + pNum;

        var link = document.createElement('a');
        link.href = part.url || '#';
        if (isCurrent) link.setAttribute('aria-current', 'true');
        link.className = 'track-step-row' + (isCurrent ? ' is-current' : '');

        var rail = document.createElement('div');
        rail.className = 'track-step-rail';
        rail.setAttribute('aria-hidden', 'true');

        var badge = document.createElement('span');
        badge.className = 'track-step-badge';
        badge.textContent = paddedNum;

        var connector = document.createElement('span');
        connector.className = 'track-step-connector';

        rail.appendChild(badge);
        rail.appendChild(connector);

        var content = document.createElement('div');
        content.className = 'track-step-content';

        var box = document.createElement('div');
        box.className = 'track-step-box';

        if (isCurrent) {
          var metaRow = document.createElement('div');
          metaRow.className = 'flex items-center justify-between gap-2 mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400';

          var statusSpan = document.createElement('span');
          statusSpan.textContent = (isPreview ? (labelPart + ' ' + paddedNum) : ('← ' + labelInView + ' ' + paddedNum));

          var timeSpan = document.createElement('span');
          timeSpan.className = 'tabular-nums text-slate-400 dark:text-slate-500 font-normal lowercase';
          timeSpan.textContent = part.readTime ? (part.readTime + 'm') : '';

          metaRow.appendChild(statusSpan);
          metaRow.appendChild(timeSpan);

          var titleP = document.createElement('p');
          titleP.className = 'text-[13px] font-bold text-slate-900 dark:text-white leading-snug m-0';
          titleP.textContent = part.title;

          box.appendChild(metaRow);
          box.appendChild(titleP);
        } else {
          var leftSpan = document.createElement('span');
          leftSpan.className = 'text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug';
          leftSpan.textContent = part.title;

          var rightSpan = document.createElement('span');
          rightSpan.className = 'font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500 shrink-0';
          rightSpan.textContent = part.readTime ? (part.readTime + 'm') : '';

          box.appendChild(leftSpan);
          box.appendChild(rightSpan);
        }

        content.appendChild(box);
        link.appendChild(rail);
        link.appendChild(content);
        companionPlaylist.appendChild(link);
      });

      if (trackInfo.totalParts === 1) {
        var upcomingDiv = document.createElement('div');
        upcomingDiv.className = 'track-step-row is-upcoming select-none';
        upcomingDiv.setAttribute('aria-hidden', 'true');

        var upRail = document.createElement('div');
        upRail.className = 'track-step-rail';

        var upBadge = document.createElement('span');
        upBadge.className = 'track-step-badge';
        upBadge.textContent = '02';

        var upConn = document.createElement('span');
        upConn.className = 'track-step-connector';

        upRail.appendChild(upBadge);
        upRail.appendChild(upConn);

        var upContent = document.createElement('div');
        upContent.className = 'track-step-content';

        var upBox = document.createElement('div');
        upBox.className = 'track-step-box';

        var upText = document.createElement('span');
        upText.className = 'text-xs italic text-slate-400 dark:text-slate-500';
        upText.textContent = labelUpcoming;

        upBox.appendChild(upText);
        upContent.appendChild(upBox);
        upcomingDiv.appendChild(upRail);
        upcomingDiv.appendChild(upContent);
        companionPlaylist.appendChild(upcomingDiv);
      }
    }

    function markFeedCardSynced(targetCard, kind) {
      var allFeedCards = document.querySelectorAll('[data-feed-article="true"]');
      allFeedCards.forEach(function(card) {
        if (card === targetCard) {
          card.classList.add('is-feed-tracked');
          card.setAttribute('data-tracked-kind', kind);
        } else {
          card.classList.remove('is-feed-tracked');
          card.removeAttribute('data-tracked-kind');
        }
      });
    }

    function activateTrack(seriesName, partNum, articleMeta) {
      var key = (seriesName || '').toLowerCase().trim();
      var trackInfo = trackMap[key];
      if (!trackInfo) return;

      var activePart = partNum > 0 ? partNum : 1;
      var partInfo = trackInfo.partMap[activePart];
      var isPreview = !!(articleMeta && articleMeta.isPreview);
      var resolvedTitle = (articleMeta && articleMeta.title) || (partInfo && partInfo.title) || trackInfo.seriesName;
      var resolvedUrl = (articleMeta && articleMeta.url) || (partInfo && partInfo.url) || '#';
      var resolvedReadTime = (articleMeta && articleMeta.readTime) || (partInfo && partInfo.readTime) || '';

      if (companionCard) companionCard.classList.remove('is-standalone-mode');
      if (standaloneView) standaloneView.classList.add('hidden');
      if (seriesContextView) seriesContextView.classList.remove('hidden');

      if (companionModeLabel) {
        companionModeLabel.textContent = isPreview ? labelPreviewTrack : labelActiveTrack;
      }
      if (contextPartBadge) {
        contextPartBadge.textContent = labelPart + ' ' + activePart + ' ' + labelOf + ' ' + trackInfo.totalParts;
      }
      if (contextPostTitle) {
        contextPostTitle.textContent = resolvedTitle;
        contextPostTitle.setAttribute('href', resolvedUrl);
      }
      if (contextReadTime) {
        contextReadTime.textContent = resolvedReadTime ? (resolvedReadTime + ' ' + labelMin) : '';
      }
      if (contextSeriesName) {
        contextSeriesName.textContent = trackInfo.seriesName;
      }
      if (companionRoadmapLink && trackInfo.slug) {
        companionRoadmapLink.setAttribute('href', seriesBaseUrl + '#' + trackInfo.slug);
      }

      renderCompanionProgress(trackInfo.totalParts, activePart);
      renderCompanionPlaylist(trackInfo, activePart, isPreview);

      Object.keys(trackMap).forEach(function(k) {
        var info = trackMap[k];
        var isCurrentTrack = (info === trackInfo);
        info.view.classList.toggle('is-active', isCurrentTrack);
        if (info.toggleBtn) info.toggleBtn.setAttribute('aria-expanded', isCurrentTrack ? 'true' : 'false');
        if (info.dotEl) info.dotEl.className = isCurrentTrack ? activeDotClass : idleDotClass;
        if (info.titleEl) info.titleEl.className = isCurrentTrack ? activeTitleClass : idleTitleClass;
      });
    }

    function activateStandalone(articleTitle, articleUrl, readTime) {
      if (companionCard) companionCard.classList.add('is-standalone-mode');
      if (seriesContextView) seriesContextView.classList.add('hidden');
      if (standaloneView) standaloneView.classList.remove('hidden');

      if (standaloneTitleLink) {
        standaloneTitleLink.textContent = articleTitle;
        standaloneTitleLink.setAttribute('href', articleUrl || '#');
      }
      if (standaloneReadTime) {
        standaloneReadTime.textContent = readTime ? (readTime + 'm') : '';
      }
      if (contextPostTitle) {
        contextPostTitle.textContent = articleTitle;
        contextPostTitle.setAttribute('href', articleUrl || '#');
      }

      Object.keys(trackMap).forEach(function(k) {
        var info = trackMap[k];
        info.view.classList.remove('is-active');
        if (info.toggleBtn) info.toggleBtn.setAttribute('aria-expanded', 'false');
        if (info.dotEl) info.dotEl.className = idleDotClass;
        if (info.titleEl) info.titleEl.className = idleTitleClass;
      });
    }

    if (standaloneJumpFlagshipBtn) {
      standaloneJumpFlagshipBtn.addEventListener('click', function() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    function hideSeriesConnectorLine() {
      if (connectorSvg) {
        connectorSvg.classList.remove('is-visible');
      }
    }

    function updateSeriesConnectorLine() {
      if (!connectorSvg || !connectorPath) return;

      if (window.innerWidth < 1024 || isPreviewMode || !lastSyncedCard) {
        hideSeriesConnectorLine();
        return;
      }

      if (lastSyncedCard.getAttribute('data-tracked-kind') !== 'series') {
        hideSeriesConnectorLine();
        return;
      }

      if (!seriesContextView || seriesContextView.classList.contains('hidden')) {
        hideSeriesConnectorLine();
        return;
      }

      var cardEl = lastSyncedCard.querySelector('.spotlight-hero, .blog-card-horizontal') || lastSyncedCard;
      var badgeEl = companionPlaylist ? companionPlaylist.querySelector('.track-step-row.is-current .track-step-badge') : null;
      if (!cardEl || !badgeEl) {
        hideSeriesConnectorLine();
        return;
      }

      var cardRect = cardEl.getBoundingClientRect();
      var badgeRect = badgeEl.getBoundingClientRect();
      var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      var headerClearance = 76;

      if (
        badgeRect.width === 0 ||
        badgeRect.height === 0 ||
        cardRect.bottom <= headerClearance + 16 ||
        cardRect.top >= viewportHeight - 16 ||
        cardRect.right >= badgeRect.left - 8
      ) {
        hideSeriesConnectorLine();
        return;
      }

      var rawStartY = (cardRect.top + cardRect.bottom) / 2;
      var minStartY = Math.max(cardRect.top + 28, headerClearance + 12);
      var maxStartY = Math.min(cardRect.bottom - 28, viewportHeight - 20);
      if (minStartY > maxStartY) {
        hideSeriesConnectorLine();
        return;
      }

      var x1 = Math.round(cardRect.right * 10) / 10;
      var targetBadgeY = badgeRect.top + badgeRect.height / 2;
      // If badge center Y is within card vertical span, align y1 directly with y2 for a clean straight horizontal bridge!
      var targetStartY = (targetBadgeY >= minStartY && targetBadgeY <= maxStartY) ? targetBadgeY : rawStartY;
      var y1 = Math.round(Math.max(minStartY, Math.min(maxStartY, targetStartY)) * 10) / 10;
      var x2 = Math.round((badgeRect.left - 3) * 10) / 10;
      var y2 = Math.round(targetBadgeY * 10) / 10;

      var companionRect = companionCard ? companionCard.getBoundingClientRect() : null;
      var gutterRight = companionRect && companionRect.left > x1 + 12 ? companionRect.left : x2;
      var gutterWidth = Math.max(12, gutterRight - x1);
      var midX = Math.round((x1 + gutterWidth * 0.5) * 10) / 10;
      var dy = y2 - y1;
      var pathData = '';

      // Professional technical blueprint connector:
      // Emerges cleanly from the right edge of the card, routes horizontally, then makes a crisp
      // rounded orthogonal transition into the active step badge in the sidebar companion.
      var r = Math.min(8, Math.abs(dy) / 2, Math.max(3, gutterWidth * 0.25));
      if (Math.abs(dy) < 2) {
        pathData = 'M ' + x1 + ' ' + y1 + ' L ' + x2 + ' ' + y2;
      } else {
        var signY = dy > 0 ? 1 : -1;
        pathData =
          'M ' + x1 + ' ' + y1 +
          ' L ' + (midX - r) + ' ' + y1 +
          ' Q ' + midX + ' ' + y1 + ' ' + midX + ' ' + (y1 + signY * r) +
          ' L ' + midX + ' ' + (y2 - signY * r) +
          ' Q ' + midX + ' ' + y2 + ' ' + (midX + r) + ' ' + y2 +
          ' L ' + x2 + ' ' + y2;
      }

      connectorPath.setAttribute('d', pathData);
      if (connectorGlow) connectorGlow.setAttribute('d', pathData);
      if (anchorStartRing) {
        anchorStartRing.setAttribute('cx', x1);
        anchorStartRing.setAttribute('cy', y1);
      }
      if (anchorStart) {
        anchorStart.setAttribute('cx', x1);
        anchorStart.setAttribute('cy', y1);
      }
      if (anchorEnd) {
        // Minimalist terminal tick flush with step badge
        anchorEnd.setAttribute(
          'd',
          'M ' + (x2 - 3) + ' ' + (y2 - 2.5) + ' L ' + x2 + ' ' + y2 + ' L ' + (x2 - 3) + ' ' + (y2 + 2.5)
        );
      }

      connectorSvg.classList.add('is-visible');
    }

    function evaluateActiveFeedCard(forceSyncSpine) {
      var feedArticles = document.querySelectorAll('[data-feed-article="true"]');
      if (!feedArticles || feedArticles.length === 0) return;

      var headerOffset = 75;
      var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
      var focalY = headerOffset + (viewportHeight - headerOffset) * 0.42;

      var activeTarget = null;
      var bestScore = -Infinity;

      for (var i = 0; i < feedArticles.length; i++) {
        var card = feedArticles[i];
        if (card.offsetParent === null) continue;
        var rect = card.getBoundingClientRect();

        if (rect.bottom <= headerOffset || rect.top >= viewportHeight) continue;

        var visibleTop = Math.max(headerOffset, rect.top);
        var visibleBottom = Math.min(viewportHeight, rect.bottom);
        var visibleHeight = Math.max(0, visibleBottom - visibleTop);
        if (visibleHeight <= 0) continue;

        var containsFocal = (rect.top <= focalY && rect.bottom >= focalY);
        var cardCenter = (rect.top + rect.bottom) / 2;
        var distToFocal = Math.abs(cardCenter - focalY);

        var score = 0;
        if (containsFocal) score += 10000;
        score += visibleHeight * 10;
        score -= distToFocal;

        if (score > bestScore) {
          bestScore = score;
          activeTarget = card;
        }
      }

      if (!activeTarget) return;

      if (!forceSyncSpine && isPreviewMode && activeTarget === lastSyncedCard) {
        return;
      }
      isPreviewMode = false;
      lastSyncedCard = activeTarget;

      var seriesName = activeTarget.getAttribute('data-article-series') || '';
      var seriesOrder = parseInt(activeTarget.getAttribute('data-article-series-order') || '0', 10);
      var articleTitle = activeTarget.getAttribute('data-article-title') || '';
      var articleUrl = activeTarget.getAttribute('data-article-url') || '';
      var articleReadTime = activeTarget.getAttribute('data-article-readingtime') || '';

      var sKey = seriesName.toLowerCase().trim();
      var meta = {
        title: articleTitle,
        url: articleUrl,
        readTime: articleReadTime,
        isPreview: false
      };

      if (sKey && trackMap[sKey]) {
        markFeedCardSynced(activeTarget, 'series');
        activateTrack(seriesName, seriesOrder > 0 ? seriesOrder : 1, meta);
      } else if (articleTitle) {
        markFeedCardSynced(activeTarget, 'standalone');
        activateStandalone(articleTitle, articleUrl, articleReadTime);
      }
      updateSeriesConnectorLine();
    }

    var ticking = false;
    function onScroll() {
      if (!ticking) {
        window.requestAnimationFrame(function() {
          evaluateActiveFeedCard(false);
          updateSeriesConnectorLine();
          ticking = false;
        });
        ticking = true;
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    window.addEventListener('gcloudcafe:feed-updated', function() {
      evaluateActiveFeedCard(true);
    });

    if (defaultSeriesKey && trackMap[defaultSeriesKey.toLowerCase()]) {
      var def = trackMap[defaultSeriesKey.toLowerCase()];
      activateTrack(def.seriesName, def.defaultOrder || 1);
    }
    evaluateActiveFeedCard();
    window.requestAnimationFrame(updateSeriesConnectorLine);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSidebarSeriesHub);
  } else {
    initSidebarSeriesHub();
  }
