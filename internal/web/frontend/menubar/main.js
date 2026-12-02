        // The settings, base path and version arrive in a JSON block the page
        // fills, so the script carries no server values of its own. A page
        // without the block keeps the defaults silently; a block that is broken
        // is reported, because that is a server bug, not a host without it.
        const MENUBAR_DATA = (() => {
            const block = document.getElementById("onwatch-menubar-data");
            if (!block) {
                return {};
            }
            try {
                const data = JSON.parse(block.textContent);
                if (data && typeof data === "object") {
                    return data;
                }
                console.error("menubar: the server data block is not an object; using defaults");
            } catch (error) {
                console.error("menubar: cannot parse the server data block; using defaults", error);
            }
            return {};
        })();
        window.__ONWATCH_MENUBAR__ = MENUBAR_DATA.bootstrap || {};

        (() => {
            const API_BASE = MENUBAR_DATA.base_path || "";
            const MENUBAR_VERSION = MENUBAR_DATA.version || "dev";
            const STATUS_STORAGE_KEY = "menubar_status_display";
            const VIEW_STORAGE_KEY = "menubar_view_mode";
            const ORDER_STORAGE_KEY = "menubar_provider_order";
            const THEME_STORAGE_KEY = "menubar_theme_mode";
            // The last successful summary, so the popover paints instantly on
            // open instead of flashing a loading card. One versioned entry,
            // overwritten on every success.
            const SNAPSHOT_CACHE_KEY = "menubar_snapshot_cache";
            const SNAPSHOT_CACHE_VERSION = 1;
            const VIEW_ORDER = ["minimal", "standard", "detailed"];
            const THEME_MODES = ["system", "light", "dark"];

            const icons = {
                star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20"/><path d="M2 12h20"/><path d="M4.93 4.93 19.07 19.07"/><path d="M19.07 4.93 4.93 19.07"/></svg>',
                settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .32 1.82l.05.05a2 2 0 0 1-2.82 2.83l-.06-.06a1.6 1.6 0 0 0-1.81-.33 1.6 1.6 0 0 0-.99 1.48V21a2 2 0 0 1-4 0v-.08a1.6 1.6 0 0 0-.99-1.48 1.6 1.6 0 0 0-1.81.33l-.06.06A2 2 0 0 1 4.4 17l.06-.05A1.6 1.6 0 0 0 4.79 15a1.6 1.6 0 0 0-1.48-.99H3.2a2 2 0 1 1 0-4h.08A1.6 1.6 0 0 0 4.76 9a1.6 1.6 0 0 0-.33-1.82l-.06-.05A2 2 0 1 1 7.2 4.3l.06.05a1.6 1.6 0 0 0 1.81.33 1.6 1.6 0 0 0 .99-1.48V3.1a2 2 0 0 1 4 0v.08a1.6 1.6 0 0 0 .99 1.48 1.6 1.6 0 0 0 1.81-.33l.06-.05a2 2 0 1 1 2.82 2.82l-.05.06A1.6 1.6 0 0 0 19.4 9c0 .64.37 1.22.95 1.49.17.08.35.11.54.11h.08a2 2 0 0 1 0 4h-.08a1.6 1.6 0 0 0-1.49.95Z"/></svg>',
                close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6 18 18"/><path d="M18 6 6 18"/></svg>',
                back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18 9 12l6-6"/></svg>',
                refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/></svg>',
                clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
                grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="8" cy="7" r="1.5"/><circle cx="8" cy="12" r="1.5"/><circle cx="8" cy="17" r="1.5"/><circle cx="16" cy="7" r="1.5"/><circle cx="16" cy="12" r="1.5"/><circle cx="16" cy="17" r="1.5"/></svg>',
                arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 6-6 6 6"/></svg>',
                arrowDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m6 10 6 6 6-6"/></svg>',
            };

            const statusDisplayOptions = [
                { mode: "multi_provider", label: "Multi-provider", detail: () => "Select up to three quotas." },
                { mode: "critical_count", label: "Critical count", detail: (snapshot) => `Shows ${aggregateAlertCount(snapshot)} alerts.` },
                { mode: "icon_only", label: "Icon only", detail: () => "Shows only the tray icon." }
            ];

            const bootstrap = normalizePreferences(window.__ONWATCH_MENUBAR__ || {});
            const pageQuery = new URLSearchParams(window.location.search);
            const requestedView = (() => {
                const query = pageQuery.get("view");
                return query ? normalizeView(query) : "";
            })();
            // Host override (GNOME WebKit often reports light even on a dark panel).
            // ?system_prefers_dark=1|0 from the desktop companion / extension.
            const hostSystemPrefersDark = (() => {
                const q = (pageQuery.get("system_prefers_dark") || "").toLowerCase();
                if (q === "1" || q === "true" || q === "dark" || q === "yes") {
                    return true;
                }
                if (q === "0" || q === "false" || q === "light" || q === "no") {
                    return false;
                }
                if (typeof window.__onwatchSystemPrefersDark === "boolean") {
                    return window.__onwatchSystemPrefersDark;
                }
                return null;
            })();
            const mediaPrefersDark = !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
            const storedStatus = readStoredStatusDisplay();
            const storedOrder = readStoredProviderOrder();

            if (storedStatus) {
                bootstrap.status_display = storedStatus;
            }
            if (storedOrder.length > 0 && (!bootstrap.providers_order || bootstrap.providers_order.length === 0)) {
                bootstrap.providers_order = storedOrder;
            }

            const state = {
                snapshot: null,
                providerOptions: [],
                preferences: bootstrap,
                draft: null,
                view: requestedView || normalizeView(bootstrap.default_view || "standard"),
                loading: true,
                saving: false,
                settingsOpen: false,
                error: "",
                draggingProviderID: "",
                systemPrefersDark: hostSystemPrefersDark !== null ? hostSystemPrefersDark : mediaPrefersDark,
                hostSystemPrefersDark,
                quotaSelectionExpanded: true
            };

            const shell = document.getElementById("menubar-shell");
            const body = document.getElementById("menubar-body");
            const settingsPanel = document.getElementById("settings-panel");
            const settingsBody = document.getElementById("settings-body");
            const header = document.querySelector(".menubar-header");
            const headerCluster = document.querySelector(".header-cluster");
            const footer = document.querySelector(".menubar-footer");
            const settingsHeader = settingsPanel.querySelector(".settings-header");
            const settingsFooter = settingsPanel.querySelector(".settings-footer");
            const headerValue = document.getElementById("header-value");
            const headerCount = document.getElementById("header-count");
            const headerUpdated = document.getElementById("header-updated");
            const viewPill = document.getElementById("view-pill");
            const settingsNote = document.getElementById("settings-note");
            const footerVersion = document.getElementById("footer-version");
            let refreshTimer = null;
            let ageTickTimer = null;
            let resizeFrame = 0;
            let resizeTimer = 0;
            let lastReportedHeight = null;
            let autoSaveTimer = null;
            // Without the recovery script the rest of the quick view must still work.
            const mistralRecovery = !window.MistralRecovery ? { suspended: false, markup: () => "", grantResult() {}, hide() {} } : new window.MistralRecovery({
                root: body, endpoint: API_BASE + '/api/menubar/mistral/retry',
                grant: window.__onwatchCanGrantBrowserAccess ? () => sendNativeAction('grant_browser_access') : undefined,
                refresh: async signal => {
                    await loadSnapshot(signal);
                    return (state.snapshot?.providers || []).find(p => p.base_provider === 'mistral')?.connection;
                },
                render: () => render()
            });
            window.__onwatchBrowserGrantResult = (result, refresh = true) => {
                mistralRecovery.grantResult(result);
                if (refresh && result !== 'idle' && result !== 'pending') void loadSnapshot();
            };
            // Native hosts call this from the popover show path. It is the
            // same coalesced fresh fetch, not a no-op soft refresh.
            window.__onwatchMenubarShown = () => {
                requestFreshSnapshot();
            };
            window.__onwatchMenubarRefresh = () => {
                mistralRecovery.suspended = false;
                sendNativeAction('browser_access_status');
                // Always a real fetch (cache: "no-store"), coalesced with any
                // in-flight request by the generation guard.
                void refreshData();
            };

            if (footerVersion) {
                footerVersion.textContent = `v${MENUBAR_VERSION || "-"}`;
            }

            document.getElementById("brand-mark").innerHTML = icons.star;
            document.getElementById("settings-toggle").innerHTML = icons.settings;
            const embedded = (() => {
                try {
                    return window.self !== window.top;
                } catch (_e) {
                    return true;
                }
            })();
            if (embedded) {
                document.body.classList.add("embedded");
            }
            document.getElementById("close-button").innerHTML = icons.close;
            document.getElementById("settings-back").innerHTML = icons.back;
            document.getElementById("settings-close").innerHTML = icons.close;
            document.getElementById("refresh-icon").innerHTML = icons.refresh;

            document.getElementById("view-toggle").addEventListener("click", () => {
                state.view = nextView(state.view);
                writeStoredViewMode(state.view);
                if (state.settingsOpen && state.draft) {
                    state.draft.default_view = state.view;
                    scheduleAutoSave();
                }
                render();
            });
            // Only follow CSS media when the host did not pin system dark/light.
            const themeMedia = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
            if (state.hostSystemPrefersDark === null && themeMedia && typeof themeMedia.addEventListener === "function") {
                themeMedia.addEventListener("change", (event) => {
                    state.systemPrefersDark = !!event.matches;
                    applyTheme();
                    queueResizeReport();
                });
            } else if (state.hostSystemPrefersDark === null && themeMedia && typeof themeMedia.addListener === "function") {
                themeMedia.addListener((event) => {
                    state.systemPrefersDark = !!event.matches;
                    applyTheme();
                    queueResizeReport();
                });
            }
            document.getElementById("settings-toggle").addEventListener("click", () => openSettings());
            document.getElementById("settings-back").addEventListener("click", () => closeSettings());
            document.getElementById("settings-close").addEventListener("click", () => closeSettings());
            headerCluster.addEventListener("click", () => openDashboard());
            document.getElementById("close-button").addEventListener("click", () => closeMenubar());
            document.getElementById("refresh-button").addEventListener("click", () => void refreshData());
            document.getElementById("settings-save").addEventListener("click", () => closeSettings());
            settingsBody.addEventListener("change", handleSettingsChange);
            settingsBody.addEventListener("click", handleSettingsClick);
            settingsBody.addEventListener("dragstart", handleSettingsDragStart);
            settingsBody.addEventListener("dragover", handleSettingsDragOver);
            settingsBody.addEventListener("drop", handleSettingsDrop);
            settingsBody.addEventListener("dragend", handleSettingsDragEnd);
            // Flip a status tooltip above its dot when it would be clipped by
            // the bottom of the scrollable body. Event delegation keeps this
            // working across re-renders, and the tip is shown by CSS hover, so
            // mouseover/focus is the first moment it has a measurable box.
            const positionTipFor = (event) => {
                if (!(event.target instanceof Element)) {
                    return;
                }
                const status = event.target.closest(".provider-status, .provider-age");
                if (status) {
                    positionStatusTip(status);
                }
            };
            document.addEventListener("mouseover", positionTipFor);
            document.addEventListener("focusin", positionTipFor);
            window.addEventListener("resize", queueResizeReport);
            // A host that missed the first report (bridge or iframe listener not
            // yet ready) must still get a later one. Re-arm the debounce on
            // visibility/focus so a same-height report is not suppressed forever.
            const rearmResizeReport = () => {
                resizeReportDelivered = false;
                queueResizeReport();
            };
            document.addEventListener("visibilitychange", () => {
                if (!document.hidden) {
                    rearmResizeReport();
                    // Timers are throttled or suspended in a hidden popover, so
                    // catch up immediately on show instead of waiting a tick.
                    requestFreshSnapshot();
                }
            });
            window.addEventListener("focus", () => {
                rearmResizeReport();
                requestFreshSnapshot();
            });

            async function init() {
                applyTheme();
                // Paint the last-known snapshot immediately, then fetch. Ages
                // are computed from the stored timestamps, so a restored
                // snapshot shows its real age rather than looking live. The
                // guarded variant clears a cache that cannot render and falls
                // back to the empty state, so startup always reaches the fetch.
                restoreCachedSnapshotSafely();
                render();
                await Promise.all([loadPreferences(), loadSnapshot()]);
            }

            async function loadPreferences() {
                try {
                    const response = await menubarFetch(API_BASE + "/api/menubar/preferences", {
                        credentials: "same-origin",
                        cache: "no-store",
                        headers: { "Accept": "application/json" }
                    });
                    if (!response.ok) {
                        throw new Error(`preferences ${response.status}`);
                    }
                    const data = await response.json();
                    state.providerOptions = Array.isArray(data.providers) ? data.providers : [];
                    const preferences = normalizePreferences(data);
                    const localStatus = readStoredStatusDisplay();
                    const localOrder = readStoredProviderOrder();
                    if (localStatus) {
                        preferences.status_display = localStatus;
                    }
                    preferences.providers_order = mergeProviderOrder(
                        preferences.providers_order.length > 0 ? preferences.providers_order : localOrder,
                        state.providerOptions.map((provider) => provider.id)
                    );
                    state.preferences = preferences;
                    if (!state.settingsOpen) {
                        state.draft = null;
                    }
                    writeStoredThemeMode(preferences.theme);
                    applyTheme();
                    if (!requestedView) {
                        state.view = normalizeView(preferences.default_view || state.view);
                    }
                    writeStoredStatusDisplay(preferences.status_display);
                    writeStoredProviderOrder(preferences.providers_order);
                    resetRefreshTimer();
                    render();
                } catch (error) {
                    resetRefreshTimer();
                    render();
                }
            }

            // Manual, periodic, native-show and recovery refreshes can overlap.
            // Each request takes a generation when it starts, and a response
            // is applied and persisted only if it is newer than the last one
            // applied. The snapshot's generated_at is a second guard, so a
            // request that started later but carries an older build cannot
            // roll the numbers and ages backwards either.
            let snapshotGeneration = 0;
            let appliedSnapshotGeneration = 0;
            let appliedSnapshotTime = null;

            function snapshotBuildTime(snapshot) {
                const raw = snapshot && (snapshot.generated_at || snapshot.generatedAt);
                const parsed = raw ? Date.parse(raw) : NaN;
                return Number.isFinite(parsed) ? parsed : null;
            }

            function isNewerSnapshot(generation, snapshot) {
                if (generation <= appliedSnapshotGeneration) {
                    return false;
                }
                const built = snapshotBuildTime(snapshot);
                if (built !== null && appliedSnapshotTime !== null && built < appliedSnapshotTime) {
                    return false;
                }
                return true;
            }

            function applySnapshot(generation, snapshot) {
                if (!isNewerSnapshot(generation, snapshot)) {
                    return false;
                }
                appliedSnapshotGeneration = generation;
                const built = snapshotBuildTime(snapshot);
                if (built !== null) {
                    appliedSnapshotTime = built;
                }
                state.snapshot = snapshot;
                state.error = "";
                // Live state and the persisted cache follow the same rule.
                writeCachedSnapshot(snapshot);
                return true;
            }

            // Every request gets a deadline. The daemon can accept the socket
            // and never reply; without one the in-flight flag never clears,
            // later show/focus refreshes are swallowed and the 60s tick piles
            // up hung connections until the host's per-origin limit blocks
            // preference saves. A timeout rejects like any other failure, so
            // the last data stays on screen.
            const MENUBAR_FETCH_TIMEOUT_MS = 20000;
            function menubarFetch(url, options, timeoutMs) {
                const opts = Object.assign({}, options || {});
                const controller = new AbortController();
                const external = opts.signal;
                if (external) {
                    if (external.aborted) {
                        controller.abort();
                    } else {
                        external.addEventListener("abort", () => controller.abort(), { once: true });
                    }
                }
                // jsdom/node keep the process alive for a pending timer, so a
                // hung request must always be released (real browsers abort the
                // fetch itself at this deadline).
                const timer = setTimeout(() => {
                    const timeout = new Error("request timed out");
                    timeout.name = "TimeoutError";
                    controller.abort(timeout);
                }, timeoutMs > 0 ? timeoutMs : MENUBAR_FETCH_TIMEOUT_MS);
                opts.signal = controller.signal;
                return fetch(url, opts).finally(() => clearTimeout(timer));
            }

            async function loadSnapshot(signal) {
                const generation = ++snapshotGeneration;
                if (generation > appliedSnapshotGeneration && state.snapshot == null && !state.loading) {
                    // Only the very first load shows a placeholder; with data on
                    // screen a refresh repaints once, when the answer arrives.
                    state.loading = true;
                    render();
                }
                try {
                    const response = await menubarFetch(API_BASE + "/api/menubar/summary", {
                        signal,
                        credentials: "same-origin",
                        cache: "no-store",
                        headers: { "Accept": "application/json" }
                    });
                    if (!response.ok) {
                        throw new Error(`summary ${response.status}`);
                    }
                    if (response.headers && response.headers.get("X-Onwatch-Refreshing") === "1") {
                        scheduleRefreshFollowUp();
                    }
                    applySnapshot(generation, await response.json());
                } catch (error) {
                    if (signal) throw error;
                    // A superseded request's failure must not replace the error
                    // state of a newer, already-applied snapshot.
                    if (generation >= appliedSnapshotGeneration) {
                        state.error = error && error.message ? error.message : "Unable to load menubar data.";
                    }
                } finally {
                    if (generation >= appliedSnapshotGeneration) {
                        state.loading = false;
                    }
                    render();
                }
            }

            // The daemon answered from its cache while a rebuild runs: fetch
            // once more shortly after to pick up the rebuilt snapshot. One
            // pending follow-up at a time.
            // A follow-up's own answer never schedules another one, so a
            // daemon whose builds keep failing cannot drive a fetch loop.
            let refreshFollowUpTimer = null;
            let refreshFollowUpAt = 0;
            function scheduleRefreshFollowUp() {
                if (refreshFollowUpTimer || Date.now() - refreshFollowUpAt < 10000) {
                    return;
                }
                refreshFollowUpTimer = window.setTimeout(() => {
                    refreshFollowUpTimer = null;
                    refreshFollowUpAt = Date.now();
                    requestFreshSnapshot();
                }, 1500);
            }

            async function refreshData() {
                await Promise.all([loadPreferences(), loadSnapshot()]);
            }

            // requestFreshSnapshot is the show/visibility path: every time the
            // popover becomes visible (native show, window focus, tab
            // visibility) ask for a summary, so a page whose timers were
            // suspended catches up immediately. It rides the existing
            // generation guard and coalesces with any in-flight fetch, so a
            // burst of show/focus events cannot stack requests.
            let pendingFreshSnapshot = false;
            let freshSnapshotInFlight = false;
            function requestFreshSnapshot() {
                if (freshSnapshotInFlight) {
                    pendingFreshSnapshot = true;
                    return;
                }
                freshSnapshotInFlight = true;
                pendingFreshSnapshot = false;
                void loadSnapshot().finally(() => {
                    freshSnapshotInFlight = false;
                    if (pendingFreshSnapshot) {
                        pendingFreshSnapshot = false;
                        requestFreshSnapshot();
                    }
                });
            }

            // Native popover hosts: macOS registers one WKScriptMessageHandler per
            // channel; Windows (WebView2) has a single string channel, so the
            // message is wrapped with its channel name for the host to route.
            function nativeHandler(name) {
                const webkit = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers[name];
                if (webkit && typeof webkit.postMessage === "function") {
                    return webkit;
                }
                const webview2 = window.chrome && window.chrome.webview;
                if (webview2 && typeof webview2.postMessage === "function") {
                    return { postMessage: (body) => webview2.postMessage(JSON.stringify({ channel: name, body })) };
                }
                return null;
            }

            function sendNativeAction(action) {
                try {
                    const handler = nativeHandler("onwatchAction");
                    if (handler) {
                        handler.postMessage(action);
                        return true;
                    }
                } catch (error) {
                    return false;
                }
                return false;
            }

            function openDashboard() {
                if (sendNativeAction("open_dashboard")) {
                    return;
                }
                if (embedded) {
                    // An editor webview routes window.open to the system browser. Never
                    // navigate this frame: the dashboard refuses to be framed and the
                    // sidebar would go blank.
                    try {
                        window.open("/", "_blank", "noopener,noreferrer");
                    } catch (_e) {
                        // ignore
                    }
                    return;
                }
                // Prefer a new tab/window so a tray WebView is not replaced by the full dashboard.
                try {
                    const opened = window.open("/", "_blank", "noopener,noreferrer");
                    if (opened) {
                        return;
                    }
                } catch (_e) {
                    // fall through
                }
                window.location.href = "/";
            }

            function closeMenubar() {
                mistralRecovery.hide();
                // Native hosts (macOS WKWebView / Windows WebView2) hide the popover.
                if (sendNativeAction("close")) {
                    return;
                }
                // Browser-only fallback. Never navigate to "/" — that loads the full
                // dashboard (or /login) inside the tray surface and looks like a logout.
                try {
                    if (typeof window.close === "function") {
                        window.close();
                    }
                } catch (_e) {
                    // ignore
                }
            }

            async function savePreferences() {
                if (state.saving) {
                    return;
                }
                const draft = normalizePreferences(state.draft || state.preferences);
                draft.providers_order = mergeProviderOrder(draft.providers_order, state.providerOptions.map((provider) => provider.id));
                state.saving = true;
                renderSettings();
                try {
                    const response = await fetch(API_BASE + "/api/menubar/preferences", {
                        method: "PUT",
                        credentials: "same-origin",
                        cache: "no-store",
                        headers: {
                            "Accept": "application/json",
                            "Content-Type": "application/json",
                            "X-Requested-With": "XMLHttpRequest"
                        },
                        body: JSON.stringify(draft)
                    });
                    if (!response.ok) {
                        throw new Error(`save ${response.status}`);
                    }
                    const data = await response.json();
                    state.providerOptions = Array.isArray(data.providers) ? data.providers : state.providerOptions;
                    state.preferences = normalizePreferences(data);
                    state.preferences.providers_order = mergeProviderOrder(
                        draft.providers_order,
                        state.providerOptions.map((provider) => provider.id)
                    );
                    writeStoredStatusDisplay(state.preferences.status_display);
                    writeStoredProviderOrder(state.preferences.providers_order);
                    writeStoredThemeMode(state.preferences.theme);
                    writeStoredViewMode(state.view);
                    state.draft = null;
                    applyTheme();
                    state.settingsOpen = false;
                    state.error = "";
                    settingsNote.textContent = "saved";
                    resetRefreshTimer();
                    await loadSnapshot();
                } catch (error) {
                    settingsNote.textContent = "save failed";
                } finally {
                    state.saving = false;
                    render();
                }
            }

            function scheduleAutoSave(delayMs) {
                if (autoSaveTimer) clearTimeout(autoSaveTimer);
                autoSaveTimer = setTimeout(() => {
                    autoSaveTimer = null;
                    void autoSavePreferences();
                }, delayMs || 500);
            }

            async function autoSavePreferences() {
                if (state.saving || !state.draft) return;
                const draft = normalizePreferences(state.draft);
                draft.providers_order = mergeProviderOrder(draft.providers_order, state.providerOptions.map((p) => p.id));
                state.saving = true;
                settingsNote.textContent = "saving…";
                renderSettings();
                try {
                    const response = await fetch(API_BASE + "/api/menubar/preferences", {
                        method: "PUT",
                        credentials: "same-origin",
                        cache: "no-store",
                        headers: {
                            "Accept": "application/json",
                            "Content-Type": "application/json",
                            "X-Requested-With": "XMLHttpRequest"
                        },
                        body: JSON.stringify(draft)
                    });
                    if (!response.ok) throw new Error(`save ${response.status}`);
                    const data = await response.json();
                    state.providerOptions = Array.isArray(data.providers) ? data.providers : state.providerOptions;
                    state.preferences = normalizePreferences(data);
                    state.preferences.providers_order = mergeProviderOrder(
                        draft.providers_order,
                        state.providerOptions.map((p) => p.id)
                    );
                    writeStoredStatusDisplay(state.preferences.status_display);
                    writeStoredProviderOrder(state.preferences.providers_order);
                    writeStoredThemeMode(state.preferences.theme);
                    writeStoredViewMode(state.view);
                    if (state.settingsOpen) {
                        state.draft = normalizePreferences(state.preferences);
                        state.draft.default_view = normalizeView(state.view || state.draft.default_view);
                    }
                    state.error = "";
                    settingsNote.textContent = "saved";
                    applyTheme();
                    resetRefreshTimer();
                    loadSnapshot();
                } catch (error) {
                    settingsNote.textContent = "save failed";
                } finally {
                    state.saving = false;
                    renderSettings();
                }
            }

            function openSettings() {
                const draft = normalizePreferences(state.preferences);
                draft.default_view = normalizeView(state.view || draft.default_view);
                draft.providers_order = mergeProviderOrder(draft.providers_order, state.providerOptions.map((provider) => provider.id));
                state.draft = draft;
                state.settingsOpen = true;
                settingsNote.textContent = "";
                render();
            }

            function closeSettings() {
                if (autoSaveTimer && state.draft) {
                    clearTimeout(autoSaveTimer);
                    autoSaveTimer = null;
                    void autoSavePreferences();
                }
                state.settingsOpen = false;
                state.draft = null;
                state.draggingProviderID = "";
                render();
            }

            function handleSettingsChange(event) {
                if (!state.draft) {
                    return;
                }
                const target = event.target;
                if (!(target instanceof HTMLElement)) {
                    return;
                }
                if (target.matches('input[name="status-display"]')) {
                    state.draft.status_display.mode = target.value;
                    if (target.value === "multi_provider") {
                        ensureMultiProviderSelection();
                        state.quotaSelectionExpanded = true;
                    }
                    scheduleAutoSave();
                    renderSettings();
                    return;
                }
                if (target.matches('input[name="status-selection"]')) {
                    state.draft.status_display.selected_quotas = normalizeStatusSelections(
                        [...settingsBody.querySelectorAll('input[name="status-selection"]:checked')]
                            .map((input) => parseStatusSelectionValue(input.value))
                    );
                    state.quotaSelectionExpanded = true;
                    scheduleAutoSave();
                    renderSettings();
                    return;
                }
                if (target.matches('input[name="visible-provider"]')) {
                    const visible = [...settingsBody.querySelectorAll('input[name="visible-provider"]:checked')].map((input) => input.value);
                    if (visible.length === state.providerOptions.length) {
                        state.draft.visible_providers = [];
                    } else {
                        state.draft.visible_providers = visible;
                    }
                    ensureMultiProviderSelection();
                    state.quotaSelectionExpanded = true;
                    scheduleAutoSave();
                    renderSettings();
                    return;
                }
                if (target.matches('select[name="view-mode"]')) {
                    state.draft.default_view = normalizeView(target.value);
                    state.view = state.draft.default_view;
                    writeStoredViewMode(state.view);
                    scheduleAutoSave();
                    render();
                    return;
                }
                if (target.matches('select[name="theme-mode"]')) {
                    state.draft.theme = normalizeTheme(target.value);
                    scheduleAutoSave();
                    applyTheme();
                    queueResizeReport();
                    return;
                }
            }

            function handleSettingsClick(event) {
                const target = event.target instanceof Element ? event.target.closest('[data-action="toggle-quota-selection"]') : null;
                if (!(target instanceof HTMLElement)) {
                    return;
                }
                event.preventDefault();
                state.quotaSelectionExpanded = !state.quotaSelectionExpanded;
                renderSettings();
                queueResizeReport();
            }

            function handleSettingsDragStart(event) {
                if (!state.settingsOpen || !state.draft) {
                    return;
                }
                const item = event.target instanceof Element ? event.target.closest(".provider-order-item") : null;
                if (!(item instanceof HTMLElement)) {
                    return;
                }
                state.draggingProviderID = item.dataset.providerId || "";
                item.classList.add("dragging");
                if (event.dataTransfer) {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", state.draggingProviderID);
                }
            }

            function handleSettingsDragOver(event) {
                if (!state.settingsOpen || !state.draft) {
                    return;
                }
                const list = settingsBody.querySelector("#provider-order-list");
                const dragging = list ? list.querySelector(".provider-order-item.dragging") : null;
                const item = event.target instanceof Element ? event.target.closest(".provider-order-item") : null;
                if (!(list instanceof HTMLElement) || !(dragging instanceof HTMLElement) || !(item instanceof HTMLElement) || item === dragging) {
                    return;
                }
                event.preventDefault();
                const box = item.getBoundingClientRect();
                const insertBefore = event.clientY < box.top + box.height / 2;
                if (insertBefore) {
                    list.insertBefore(dragging, item);
                } else {
                    list.insertBefore(dragging, item.nextSibling);
                }
            }

            function handleSettingsDrop(event) {
                if (!state.settingsOpen || !state.draft) {
                    return;
                }
                const list = settingsBody.querySelector("#provider-order-list");
                if (!(list instanceof HTMLElement)) {
                    return;
                }
                event.preventDefault();
                syncDraftProviderOrder(list);
            }

            function handleSettingsDragEnd(event) {
                if (!state.settingsOpen || !state.draft) {
                    return;
                }
                const item = event.target instanceof Element ? event.target.closest(".provider-order-item") : null;
                if (item instanceof HTMLElement) {
                    item.classList.remove("dragging");
                }
                const list = settingsBody.querySelector("#provider-order-list");
                if (list instanceof HTMLElement) {
                    syncDraftProviderOrder(list);
                }
                state.draggingProviderID = "";
            }

            function syncDraftProviderOrder(list) {
                state.draft.providers_order = [...list.querySelectorAll(".provider-order-item[data-provider-id]")]
                    .map((item) => item.getAttribute("data-provider-id") || "")
                    .filter(Boolean);
                scheduleAutoSave();
                renderBody();
                queueResizeReport();
            }

            function moveDraftProvider(providerID, direction) {
                if (!state.settingsOpen || !state.draft || !providerID) {
                    return;
                }
                const available = orderedProviderOptions().map((provider) => provider.id);
                const order = mergeProviderOrder(state.draft.providers_order, available);
                const from = order.indexOf(providerID);
                if (from < 0) {
                    return;
                }
                const delta = direction === "up" ? -1 : 1;
                const to = from + delta;
                if (to < 0 || to >= order.length) {
                    return;
                }
                [order[from], order[to]] = [order[to], order[from]];
                state.draft.providers_order = order;
                scheduleAutoSave();
                renderBody();
                renderSettings();
                queueResizeReport();
            }

            function render() {
                shell.className = `menubar-shell menubar-view-${escapeHTML(state.view)}${state.settingsOpen ? " settings-open" : ""}`;
                updateHeader();
                renderBody();
                renderSettings();
                settingsPanel.classList.toggle("hidden", !state.settingsOpen);
                settingsPanel.setAttribute("aria-hidden", String(!state.settingsOpen));
                viewPill.textContent = viewCode(state.view);
                queueResizeReport();
            }

            function updateHeader() {
                const providers = visibleProviders();
                headerValue.textContent = "onWatch";
                headerValue.classList.remove("hidden");
                headerValue.setAttribute("aria-hidden", "false");
                headerCount.textContent = `${providers.length} ${providers.length === 1 ? "provider" : "providers"}`;
                // Header age tracks the newest provider data (latest_at), not
                // the snapshot build time, so it keeps growing when every
                // provider has stopped polling.
                headerUpdated.textContent = ageLabelFromTimestamp(
                    state.snapshot && state.snapshot.latest_at,
                    state.snapshot && state.snapshot.updated_ago
                );
            }

            // setHTML writes markup only when it differs from what this
            // element last received. A refresh that brings the same numbers
            // (most of them) then costs no DOM work: no SVG rebuild, no layout,
            // no repaint flicker. Ages updated in place between renders stay.
            function setHTML(el, html) {
                if (el.__onwatchHTML === html) {
                    return;
                }
                el.innerHTML = html;
                el.__onwatchHTML = html;
            }

            function renderBody() {
                if (state.loading && !state.snapshot) {
                    setHTML(body, renderStateCard("Loading", "Fetching quota snapshot"));
                    return;
                }
                if (state.error && !state.snapshot) {
                    setHTML(body, renderStateCard("Unavailable", state.error));
                    return;
                }
                if (!state.snapshot || !Array.isArray(state.snapshot.providers) || state.snapshot.providers.length === 0) {
                    setHTML(body, renderStateCard("No Data", "Enable a provider to fill the tray."));
                    return;
                }
                const providers = visibleProviders();
                if (providers.length === 0) {
                    setHTML(body, renderStateCard("No Data", "Choose at least one provider."));
                    return;
                }
                if (state.view === "minimal") {
                    setHTML(body, renderMinimalView(providers));
                    return;
                }
                if (state.view === "detailed") {
                    setHTML(body, renderDetailedView(providers));
                    return;
                }
                setHTML(body, renderStandardView(providers));
            }

            function renderSettings() {
                if (!state.settingsOpen || !state.draft) {
                    setHTML(settingsBody, "");
                    document.getElementById("settings-save").disabled = false;
                    return;
                }
                ensureMultiProviderSelection();
                const draft = state.draft;
                const orderedOptions = orderedProviderOptions();
                const showAll = draft.visible_providers.length === 0;
                const statusOptions = selectableStatusQuotaOptions();
                const selectedKeys = new Set(draft.status_display.selected_quotas.map((selection) => statusSelectionKey(selection)));
                const selectedCount = draft.status_display.selected_quotas.length;
                settingsBody.__onwatchHTML = null;
                settingsBody.innerHTML = `
                    <section class="settings-section">
                        <h2>Appearance</h2>
                        <div class="settings-card">
                            <label class="settings-row">
                                <span>Density</span>
                                <select name="view-mode" aria-label="Menubar density">
                                    <option value="minimal" ${draft.default_view === "minimal" ? "selected" : ""}>Minimal</option>
                                    <option value="standard" ${draft.default_view === "standard" ? "selected" : ""}>Default</option>
                                    <option value="detailed" ${draft.default_view === "detailed" ? "selected" : ""}>Detail</option>
                                </select>
                            </label>
                            <div class="settings-hint">Minimal keeps a compact dashboard-style summary. Default shows quota cards. Detail expands bars and metadata.</div>
                            <div class="settings-divider" aria-hidden="true"></div>
                            <label class="settings-row">
                                <span>Theme</span>
                                <select name="theme-mode" aria-label="Theme mode">
                                    <option value="system" ${draft.theme === "system" ? "selected" : ""}>System</option>
                                    <option value="light" ${draft.theme === "light" ? "selected" : ""}>Light</option>
                                    <option value="dark" ${draft.theme === "dark" ? "selected" : ""}>Dark</option>
                                </select>
                            </label>
                            <div class="settings-hint">System follows macOS appearance. Light and Dark override it.</div>
                        </div>
                    </section>

                    <section class="settings-section">
                        <h2>Status Bar Display</h2>
                        <div class="settings-card">
                            ${statusDisplayOptions.map((option) => `
                                <label class="settings-option">
                                    <input type="radio" name="status-display" value="${escapeHTML(option.mode)}" ${draft.status_display.mode === option.mode ? "checked" : ""}>
                                    <span class="settings-option-copy">
                                        <strong>${escapeHTML(option.label)}</strong>
                                        ${option.detail(state.snapshot, draft) ? `<em>${escapeHTML(option.detail(state.snapshot, draft))}</em>` : ""}
                                    </span>
                                </label>
                            `).join("")}
                            ${draft.status_display.mode === "multi_provider" ? `
                                <div class="settings-divider" aria-hidden="true"></div>
                                <div class="settings-collapsible ${state.quotaSelectionExpanded ? "" : "collapsed"}" id="quota-selection-collapsible">
                                    <button type="button" class="settings-collapsible-toggle" data-action="toggle-quota-selection">
                                        <span>Select quotas (${selectedCount}/3)</span>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
                                    </button>
                                    <div class="settings-collapsible-content">
                                        <div class="settings-hint">Select quotas to display. Hidden providers do not appear here.</div>
                                        <div class="settings-checklist">
                                            ${statusOptions.map((option) => {
                                                const key = statusSelectionKey(option);
                                                const checked = selectedKeys.has(key);
                                                const disabled = !checked && selectedCount >= 3;
                                                return `
                                                    <label class="settings-check-item ${disabled ? "is-disabled" : ""}">
                                                        <input type="checkbox" name="status-selection" value="${escapeHTML(key)}" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}>
                                                        <span class="settings-check-copy">
                                                            <strong>${escapeHTML(option.provider_label)} - ${escapeHTML(option.quota_label)}</strong>
                                                            <em>${escapeHTML(compactQuotaLabel(option.quota_label, option.quota_key))} · ${escapeHTML(option.base_provider || "provider")}</em>
                                                        </span>
                                                    </label>
                                                `;
                                            }).join("") || '<div class="settings-hint">No visible provider quotas are available yet.</div>'}
                                        </div>
                                    </div>
                                </div>
                                <div class="settings-preview">
                                    <span class="settings-preview-label">Preview</span>
                                    <strong>${escapeHTML(statusDisplayPreview(state.snapshot, draft))}</strong>
                                </div>
                            ` : ""}
                        </div>
                    </section>

                    <section class="settings-section">
                        <h2>Provider Order</h2>
                        <div class="settings-card">
                            <div class="settings-hint">Drag or use arrows to reorder. Toggle visibility on the right.</div>
                            <div class="provider-order-list" id="provider-order-list">
                                ${orderedOptions.map((provider, index) => {
                                    const visible = showAll || draft.visible_providers.includes(provider.id);
                                    const canMoveUp = index > 0;
                                    const canMoveDown = index < orderedOptions.length - 1;
                                    return `
                                        <div class="provider-order-item ${visible ? "" : "is-hidden"}" draggable="true" data-provider-id="${escapeHTML(provider.id)}">
                                            <span class="provider-order-handle" aria-hidden="true">${icons.grip}</span>
                                            <span class="provider-icon ${escapeHTML(providerIconClass(provider))}" aria-hidden="true"></span>
                                            <div class="provider-order-copy">
                                                <span class="provider-order-name">${escapeHTML(provider.label)}</span>
                                                <span class="provider-order-meta">${escapeHTML(provider.base_provider || "provider")}</span>
                                            </div>
                                            <div class="provider-order-controls">
                                                <button type="button" class="provider-order-move" data-provider-move="up" data-provider-id="${escapeHTML(provider.id)}" ${canMoveUp ? "" : "disabled"} aria-label="Move ${escapeHTML(provider.label)} up" title="Move up">${icons.arrowUp}</button>
                                                <button type="button" class="provider-order-move" data-provider-move="down" data-provider-id="${escapeHTML(provider.id)}" ${canMoveDown ? "" : "disabled"} aria-label="Move ${escapeHTML(provider.label)} down" title="Move down">${icons.arrowDown}</button>
                                                <label class="provider-order-toggle">
                                                    <input type="checkbox" name="visible-provider" value="${escapeHTML(provider.id)}" ${visible ? "checked" : ""}>
                                                    <span>${visible ? "show" : "hide"}</span>
                                                </label>
                                            </div>
                                        </div>
                                    `;
                                }).join("")}
                            </div>
                        </div>
                    </section>
                `;
                document.getElementById("settings-save").disabled = state.saving;
                settingsBody.querySelectorAll("button[data-provider-move]").forEach((button) => {
                    button.addEventListener("click", () => {
                        const providerID = button.getAttribute("data-provider-id") || "";
                        const direction = button.getAttribute("data-provider-move") || "";
                        if (!providerID || !direction) {
                            return;
                        }
                        moveDraftProvider(providerID, direction);
                    });
                });
            }

            const STANDARD_COLUMNS = 4;

            // ringColumns keeps rings from orphaning on their own line: 4 fits
            // one row, 5 splits 3+2 and 6 splits 3+3. Never exceeds 4. Above 6
            // (rare) pick the widest column count that leaves no lone ring.
            function ringColumns(count) {
                if (count <= 1) return 1;
                if (count === 2) return 2;
                if (count === 3) return 3;
                if (count === 4) return 4;
                if (count === 5 || count === 6) return 3;
                for (let columns = 4; columns >= 2; columns--) {
                    if (count % columns !== 1) return columns;
                }
                return 4;
            }

            // packStandardRows greedily fills rows in the user's provider order
            // without pulling later cards forward: a card joins the current row
            // only if its span fits in the columns left, otherwise it starts a
            // new row. Every row then stretches to the full width via flex-grow.
            function packStandardRows(providers) {
                const rows = [];
                let row = [];
                let used = 0;
                providers.forEach((provider) => {
                    const span = cardSpan(provider);
                    if (row.length > 0 && used + span > STANDARD_COLUMNS) {
                        rows.push(row);
                        row = [];
                        used = 0;
                    }
                    row.push({ provider, span });
                    used += span;
                });
                if (row.length > 0) {
                    rows.push(row);
                }
                return rows;
            }

            function renderStandardView(providers) {
                const rows = packStandardRows(providers);
                return `
                    <section class="provider-grid provider-grid-standard">
                        ${rows.map((row) => `
                            <div class="provider-row">
                                ${row.map(({ provider, span }) => renderStandardCard(provider, span)).join("")}
                            </div>
                        `).join("")}
                    </section>
                `;
            }

            function renderMinimalView(providers) {
                return `
                    <section class="minimal-view">
                        ${providers.map((provider) => `
                            <article class="minimal-provider-row status-${escapeHTML(provider.status || "healthy")}">
                                ${providerHeaderMarkup(provider)}
                                <div class="minimal-quota-list">
                                    ${providerQuotas(provider).map((quota, index) => `
                                        ${index > 0 ? '<span class="inline-divider" aria-hidden="true">|</span>' : ""}
                                        <span class="minimal-quota-inline">
                                            <span class="minimal-quota-label">${escapeHTML(compactQuotaLabel(quota.label, quota.key))}</span>
                                            ${sourceTagMarkup(quota)}
                                            <span class="minimal-quota-percent">${Math.round(clampPercent(quota.percent))}%</span>
                                            <span class="minimal-quota-reset">${escapeHTML(compactResetLabel(quota))}</span>
                                        </span>
                                    `).join("")}
                                </div>
                            </article>
                        `).join("")}
                    </section>
                `;
            }

            function renderDetailedView(providers) {
                return `
                    <section class="provider-grid provider-grid-detailed">
                        ${providers.map((provider) => renderDetailedCard(provider)).join("")}
                    </section>
                `;
            }

            function renderStandardCard(provider, span) {
                const quotas = providerQuotas(provider);
                const columns = ringColumns(quotas.length);
                const ringSize = ringSizeForColumns(columns);
                return `
                    <article class="provider-card provider-card-standard status-${escapeHTML(provider.status || "healthy")}" style="--card-span:${span || cardSpan(provider)};">
                        ${standardHeaderMarkup(provider)}
                        <div class="quota-grid" style="--quota-cols:${columns};--ring-size:${ringSize}px;">
                            ${quotas.map((quota) => renderStandardQuota(quota)).join("")}
                        </div>
                    </article>
                `;
            }

            // ringSizeForColumns shrinks the ring when a card packs more quotas,
            // so a four-quota card keeps clear space around every label at 360px.
            function ringSizeForColumns(columns) {
                if (columns >= 4) return 52;
                if (columns === 3) return 56;
                return 58;
            }

            function standardStatusLabel(provider) {
                const status = String(provider && provider.status || "healthy");
                if (status === "critical" || status === "danger") return "Critical";
                if (status === "warning") return "Warning";
                return "Healthy";
            }

            // providerStaleNow re-evaluates staleness against this client's
            // wall clock, so a long-lived popover (or one whose daemon is
            // unreachable) marks a card stale without a new response. The
            // server's flag is authoritative; stale_after_seconds lets the 30s
            // age ticker make the same decision locally.
            function providerStaleNow(provider) {
                if (!provider) {
                    return false;
                }
                if (provider.stale === true) {
                    return true;
                }
                const after = Number(provider.stale_after_seconds || 0);
                if (!(after > 0)) {
                    return false;
                }
                // stale_checked_at wins when present: Anthropic hybrid cards
                // show the honest oldest quota age but judge freshness on the
                // statusline-fed primary windows.
                const checkedAt = String(provider.stale_checked_at || provider.staleCheckedAt || "");
                const source = checkedAt || String(provider.updated_at_time || provider.updatedAtTime || "");
                const then = Date.parse(source);
                if (!Number.isFinite(then) || then <= 0) {
                    return false;
                }
                return (Date.now() - then) / 1000 > after;
            }

            // providerStaleTooltip is the hover/focus text for a stale card.
            // A class reason ("network error") is paired with the age; the
            // generic server reason already reads as "no update in 14m".
            function providerStaleTooltip(provider) {
                const reason = String(provider && provider.stale_reason || "").trim();
                if (!reason) {
                    return "no update in " + providerAgeLabel(provider);
                }
                if (reason.indexOf("no update in") === 0) {
                    return reason;
                }
                const age = providerAgeLabel(provider);
                const ageText = age === "now" ? "just now" : age + " ago";
                return "Last updated " + ageText + " - " + reason;
            }

            // providerAttention is the action a card needs from the user, or
            // null when there is nothing to do. Staleness is a separate, age
            // driven state (amber label, hollow dot): it is not an attention
            // state, because old data usually needs no user action. Attention
            // wins the dot tooltip wording when both apply.
            function providerAttention(provider) {
                if (!provider) {
                    return null;
                }
                if (provider.connection && provider.connection.reason === "browser_access_denied") {
                    return "Browser access required - allow access from the menu";
                }
                const connection = String(provider.connection_status || "");
                if (connection === "reconnect") {
                    return "Reconnect required - open the dashboard to reconnect";
                }
                if (connection === "paused") {
                    const base = String(provider.base_provider || provider.id || "").split(":")[0];
                    if (base === "codex") {
                        return "Codex auth failed - run `codex auth`";
                    }
                    const label = String(provider.label || "Provider");
                    return `${label} auth failed - re-authenticate to resume`;
                }
                return null;
            }

            // providerDotTitle is the dot's accessible label and tooltip text:
            // the action the card needs when it has one, otherwise the usage
            // severity the dot has always carried.
            function providerDotTitle(provider) {
                const attention = providerAttention(provider);
                if (attention) {
                    return attention;
                }
                if (providerStaleNow(provider)) {
                    return providerStaleTooltip(provider);
                }
                const peak = Math.round(clampPercent(provider && provider.highest_percent));
                return `${standardStatusLabel(provider)} - peak ${peak}%`;
            }

            // providerStatusMarkup is the right-hand status cluster: the dot
            // plus its hover/focus tooltip. The tooltip is a custom element
            // because native title tooltips do not show reliably inside the
            // non-activating macOS WKWebView panel. The dot keeps an
            // aria-label so the reason is announced without the tooltip.
            function providerStatusMarkup(provider) {
                const status = String(provider && provider.status || "healthy");
                const dotTitle = providerDotTitle(provider);
                const attention = providerAttention(provider);
                const attentionClass = attention ? " status-attention" : "";
                const stale = providerStaleNow(provider);
                const staleClass = stale ? " is-stale" : "";
                // The ticker re-evaluates from these attributes: updated time,
                // cadence, and both candidate tooltip texts, so a card can go
                // stale while the daemon is unreachable without a re-render.
                const severityTitle = `${standardStatusLabel(provider)} - peak ${Math.round(clampPercent(provider.highest_percent))}%`;
                return `
                    <span class="provider-status" tabindex="0" role="img" aria-label="${escapeHTML(dotTitle)}" data-updated-at="${escapeHTML(provider.updated_at_time || '')}" data-stale-checked-at="${escapeHTML(provider.stale_checked_at || '')}" data-stale-after="${escapeHTML(String(provider.stale_after_seconds || 0))}" data-attention-title="${escapeHTML(attention || '')}" data-severity-title="${escapeHTML(severityTitle)}">
                        <span class="provider-status-dot status-${escapeHTML(status)}${attentionClass}${staleClass}"></span>
                        <span class="provider-status-tip" role="tooltip" aria-hidden="true">${escapeHTML(dotTitle)}</span>
                    </span>
                `;
            }

            // positionStatusTip flips a tip that would hang past the bottom of
            // the scrollable body up above its dot, so the text is never
            // clipped by the popover edge. The tip is display:none until it is
            // shown, so this runs on hover/focus, when it has a real box.
            function positionStatusTip(el) {
                el.classList.remove("tip-above");
                const tip = el.querySelector(".provider-status-tip");
                if (!tip) {
                    return;
                }
                const container = body.getBoundingClientRect();
                if (tip.getBoundingClientRect().bottom > container.bottom - 2) {
                    el.classList.add("tip-above");
                }
            }

            // providerAgeMarkup renders the freshness label. A stale label is
            // amber and gets the same custom tooltip as the dot (hover or
            // focus), with no inline text added to the card.
            function providerAgeMarkup(provider) {
                const stale = providerStaleNow(provider);
                const label = providerAgeLabel(provider);
                if (!stale) {
                    return `<span class="provider-updated" data-updated-at="${escapeHTML(provider.updated_at_time || '')}" data-updated-fallback="${escapeHTML(provider.updated_at || '')}" data-stale-after="${escapeHTML(String(provider.stale_after_seconds || 0))}">${escapeHTML(label)}</span>`;
                }
                const tooltip = providerStaleTooltip(provider);
                return `<span class="provider-age" tabindex="0" role="img" aria-label="${escapeHTML(tooltip)}" data-updated-at="${escapeHTML(provider.updated_at_time || '')}" data-stale-after="${escapeHTML(String(provider.stale_after_seconds || 0))}" data-stale-tooltip="${escapeHTML(tooltip)}">
                    <span class="provider-updated is-stale" data-updated-at="${escapeHTML(provider.updated_at_time || '')}" data-updated-fallback="${escapeHTML(provider.updated_at || '')}" data-stale-after="${escapeHTML(String(provider.stale_after_seconds || 0))}">${escapeHTML(label)}</span>
                    <span class="provider-status-tip" role="tooltip" aria-hidden="true">${escapeHTML(tooltip)}</span>
                </span>`;
            }

            // Peak chip: an inline helper so the header stays synchronous and
            // the shared schedule lives in one place (peak-hours.js). Kept in
            // the header-function region so the node tests that slice that
            // region evaluate it with no extra stub.
            function peakChipHTML(provider) {
                if (!provider || !provider.peak || typeof window === "undefined" || !window.OnWatchPeak) {
                    return "";
                }
                return window.OnWatchPeak.peakChipMarkup(provider.peak);
            }

            // Codex banked resets: a compact "1 reset" chip in the header,
            // next to where the peak chip sits on other providers. The daemon
            // only sends reset_credits when the count is positive.
            function resetChipHTML(provider) {
                const rc = provider && provider.reset_credits;
                const count = rc && Number(rc.count);
                if (!count || !Number.isFinite(count) || count <= 0) {
                    return "";
                }
                const label = count === 1 ? "1 reset" : `${count} resets`;
                let tip = count === 1 ? "1 banked reset" : `${count} banked resets`;
                const expires = rc.next_expires_at ? Date.parse(rc.next_expires_at) : NaN;
                if (Number.isFinite(expires)) {
                    const seconds = Math.max(0, (expires - Date.now()) / 1000);
                    const days = Math.floor(seconds / 86400);
                    const hours = Math.floor((seconds % 86400) / 3600);
                    const minutes = Math.floor((seconds % 3600) / 60);
                    const left = days > 0 ? `${days}d ${hours}h` : (hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`);
                    tip += ` - next expires in ${left}`;
                }
                return `<span class="peak-chip-wrap" tabindex="0" role="img" aria-label="${escapeHTML(label + ". " + tip)}">`
                    + `<span class="peak-chip reset-chip">${escapeHTML(label)}</span>`
                    + `<span class="peak-chip-tip" role="tooltip" aria-hidden="true">${escapeHTML(tip)}</span>`
                    + "</span>";
            }

            // standardHeaderMarkup keeps the icon next to a normally colored
            // name, then a compact right cluster with the freshness label and a
            // status dot whose tooltip carries the status.
            function standardHeaderMarkup(provider) {
                return `
                    <div class="provider-header">
                        <div class="provider-copy">
                            <span class="provider-icon ${escapeHTML(providerIconClass(provider))}" aria-hidden="true"></span>
                            <span class="provider-name">${escapeHTML(provider.label)}</span>
                            ${peakChipHTML(provider)}
                            ${resetChipHTML(provider)}
                        </div>
                        <span class="provider-meta">
                            ${providerAgeMarkup(provider)}
                            ${providerStatusMarkup(provider)}
                        </span>
                    </div>
 ${provider.base_provider === "mistral" && provider.subtitle ? `<div class="quota-detail-meta">${escapeHTML(provider.subtitle)}</div>` : ""}
 ${provider.base_provider === 'mistral' ? mistralRecovery.markup(provider.connection, provider.connection_status) : ''}
                `;
            }

            function renderDetailedCard(provider) {
                return `
                    <article class="provider-card provider-card-detailed status-${escapeHTML(provider.status || "healthy")}">
                        ${providerHeaderMarkup(provider)}
                        <div class="quota-detail-stack">
                            ${providerQuotas(provider).map((quota) => renderDetailedQuota(quota)).join("")}
                        </div>
                    </article>
                `;
            }

            function sourceTagMarkup(quota) {
                if (quota.is_stale) return '<span class="quota-source-tag">Stale data</span>';
                if (!quota.source || quota.source !== 'api') return '';
                const age = quota.age_seconds || 0;
                let ageText = '';
                if (age > 0 && age < 3600) ageText = Math.floor(age / 60) + 'm ago';
                else if (age >= 3600) ageText = Math.floor(age / 3600) + 'h ago';
                return `<span class="quota-source-tag">API${ageText ? `<span class="source-age">${escapeHTML(ageText)}</span>` : ''}</span>`;
            }

            function renderStandardQuota(quota) {
                const percent = clampPercent(quota.percent);
                const usage = usageSummary(quota);
                const statusNote = quotaStatusNote(quota);
                const label = fullQuotaLabel(quota);
                const fullLabel = label + statusNote;
                const fullValue = usage ? `${usage} used` : `${Math.round(percent)}%`;
                const reset = compactResetLabel(quota);
                const resetTitle = `Resets ${quota.time_until_reset || quota.reset_at || 'unknown'}`;
                return `
                    <div class="quota-tile status-${escapeHTML(quota.status || "healthy")}">
                        ${ringMarkup(percent, fullLabel, reset, resetTitle)}
                        <span class="quota-tile-label" title="${escapeHTML(fullLabel)}">${escapeHTML(label)}</span>
                        ${usage ? `<span class="quota-tile-usage" title="${escapeHTML(fullValue)}">${escapeHTML(usage)}</span>` : ''}
                    </div>
                `;
            }

            // ringMarkup draws the percent and the reset countdown inside the
            // ring; the full label and usage live below the ring as tile text.
            function ringMarkup(percent, fullLabel, reset, resetTitle) {
                const circumference = 2 * Math.PI * 15.5;
                const dash = (percent / 100) * circumference;
                return `
                    <div class="quota-ring">
                        <svg class="quota-meter" viewBox="0 0 40 40" aria-hidden="true">
                            <title>${escapeHTML(fullLabel)}: ${Math.round(percent)}%</title>
                            <circle class="quota-track" cx="20" cy="20" r="15.5"></circle>
                            <circle class="quota-fill" cx="20" cy="20" r="15.5" stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}"></circle>
                        </svg>
                        <span class="quota-ring-center">
                            <span class="quota-ring-pct${Math.round(percent) >= 100 ? ' is-wide' : ''}">${Math.round(percent)}<span class="quota-ring-unit">%</span></span>
                            <span class="quota-ring-reset" title="${escapeHTML(resetTitle)}">${escapeHTML(reset)}</span>
                        </span>
                    </div>
                `;
            }


            function renderDetailedQuota(quota) {
                const percent = clampPercent(quota.percent);
                const meta = detailedMeta(quota);
                return `
                    <section class="quota-detail-section status-${escapeHTML(quota.status || "healthy")}">
                        <div class="quota-detail-head">
                            <span class="quota-detail-label">${escapeHTML((quota.label || compactQuotaLabel(quota.label, quota.key)) + quotaStatusNote(quota))} ${sourceTagMarkup(quota)}</span>
                            <span class="quota-reset-line">${icons.clock}<span>${escapeHTML(compactResetLabel(quota))}</span></span>
                        </div>

                        <div class="quota-bar-row">
                            <div class="quota-bar-track">
                                <span class="quota-bar-fill status-${escapeHTML(quota.status || "healthy")}" style="width:${percent.toFixed(2)}%;"></span>
                            </div>
                            <span class="quota-bar-value">${Math.round(percent)}%</span>
                        </div>
                        <div class="quota-detail-meta">
                            ${meta.map((item, index) => `
                                ${index > 0 ? '<span class="detail-divider" aria-hidden="true"></span>' : ""}
                                <span>${escapeHTML(item)}</span>
                            `).join("")}
                        </div>
                    </section>
                `;
            }

            function providerHeaderMarkup(provider) {
                return `
                    <div class="provider-header">
                        <div class="provider-copy">
                            <span class="provider-icon ${escapeHTML(providerIconClass(provider))}" aria-hidden="true"></span>
                            <span class="provider-name">${escapeHTML(provider.label)}</span>
                            ${peakChipHTML(provider)}
                            ${resetChipHTML(provider)}
                        </div>
                        <span class="provider-meta">
                            ${providerAgeMarkup(provider)}
                            ${providerStatusMarkup(provider)}
                        </span>
                    </div>
 ${provider.base_provider === "mistral" && provider.subtitle ? `<div class="quota-detail-meta">${escapeHTML(provider.subtitle)}</div>` : ""}
 ${provider.base_provider === 'mistral' ? mistralRecovery.markup(provider.connection, provider.connection_status) : ''}
                `;
            }

            function renderStateCard(title, bodyCopy) {
                return `
                    <article class="state-card">
                        <strong>${escapeHTML(title)}</strong>
                        <span>${escapeHTML(bodyCopy)}</span>
                    </article>
                `;
            }

            function activePreferences() {
                return state.settingsOpen && state.draft ? state.draft : state.preferences;
            }

            function visibleProviders() {
                const snapshotProviders = Array.isArray(state.snapshot && state.snapshot.providers) ? state.snapshot.providers.slice() : [];
                const ordered = sortByProviderOrder(snapshotProviders, activePreferences().providers_order);
                const visible = activePreferences().visible_providers || [];
                if (visible.length === 0) {
                    return ordered;
                }
                const allowed = new Set(visible);
                return ordered.filter((provider) => allowed.has(provider.id) || allowed.has(provider.base_provider));
            }

            function orderedProviderOptions() {
                return sortByProviderOrder(state.providerOptions.slice(), activePreferences().providers_order);
            }

            function providerQuotas(provider) {
                return Array.isArray(provider && provider.quotas) ? provider.quotas : [];
            }

            // cardSpan is how many of the 4 columns a card occupies:
            // min(quotaCount, 4). Empty cards still take one column.
            function cardSpan(provider) {
                const count = providerQuotas(provider).length;
                return Math.max(1, Math.min(count, STANDARD_COLUMNS));
            }

            function buildAggregate(providers) {
                return providers.reduce((aggregate, provider) => {
                    const highest = clampPercent(provider.highest_percent);
                    aggregate.highest_percent = Math.max(aggregate.highest_percent, highest);
                    if (provider.status === "critical") {
                        aggregate.critical_count += 1;
                    } else if (provider.status === "warning" || provider.status === "danger") {
                        aggregate.warning_count += 1;
                    }
                    return aggregate;
                }, { highest_percent: 0, warning_count: 0, critical_count: 0 });
            }

            function normalizePreferences(raw) {
                const storedStatus = normalizeStatusDisplay(raw && raw.status_display);
                const storedTheme = readStoredThemeMode();
                const rawTheme = raw && typeof raw.theme === "string" ? normalizeTheme(raw.theme) : "";
                return {
                    enabled: raw && raw.enabled !== false,
                    default_view: normalizeView(raw && raw.default_view),
                    refresh_seconds: Math.max(parseInt(raw && raw.refresh_seconds, 10) || 60, 10),
                    providers_order: normalizeStringList(raw && raw.providers_order),
                    visible_providers: normalizeStringList(raw && raw.visible_providers),
                    warning_percent: parseInt(raw && raw.warning_percent, 10) || 70,
                    critical_percent: parseInt(raw && raw.critical_percent, 10) || 90,
                    status_display: storedStatus.mode ? storedStatus : { mode: "multi_provider", selected_quotas: [] },
                    theme: normalizeTheme(rawTheme || storedTheme || "system")
                };
            }

            function normalizeStatusDisplay(raw) {
                const mode = raw && typeof raw.mode === "string" ? raw.mode : "";
                const providerID = raw && typeof raw.provider_id === "string" ? raw.provider_id : "";
                const quotaKey = raw && typeof raw.quota_key === "string" ? raw.quota_key : "";
                const selectedQuotas = normalizeStatusSelections(raw && raw.selected_quotas, providerID, quotaKey);
                const normalizedMode = mode === "provider_specific" ? "multi_provider" : mode;
                if (!statusDisplayOptions.some((option) => option.mode === normalizedMode)) {
                    return { mode: "multi_provider", selected_quotas: selectedQuotas };
                }
                return { mode: normalizedMode, selected_quotas: normalizedMode === "multi_provider" ? selectedQuotas : [] };
            }

            function normalizeStatusSelections(values, legacyProviderID = "", legacyQuotaKey = "") {
                const rawValues = Array.isArray(values) ? values : [];
                const seen = new Set();
                const selections = [];
                for (const value of rawValues) {
                    const providerID = String(value && value.provider_id ? value.provider_id : "").trim();
                    const quotaKey = String(value && value.quota_key ? value.quota_key : "").trim();
                    if (!providerID) {
                        continue;
                    }
                    const key = `${providerID}::${quotaKey}`;
                    if (seen.has(key)) {
                        continue;
                    }
                    seen.add(key);
                    selections.push({ provider_id: providerID, quota_key: quotaKey });
                    if (selections.length === 3) {
                        return selections;
                    }
                }
                if (selections.length === 0 && legacyProviderID) {
                    return [{ provider_id: String(legacyProviderID).trim(), quota_key: String(legacyQuotaKey || "").trim() }];
                }
                return selections;
            }

            function normalizeStringList(values) {
                if (!Array.isArray(values)) {
                    return [];
                }
                const seen = new Set();
                return values
                    .map((value) => String(value || "").trim())
                    .filter((value) => value && !seen.has(value) && seen.add(value));
            }

            function mergeProviderOrder(order, availableIDs) {
                const wanted = normalizeStringList(order);
                const available = normalizeStringList(availableIDs);
                const seen = new Set();
                const merged = [];
                for (const id of wanted) {
                    if (available.includes(id) && !seen.has(id)) {
                        seen.add(id);
                        merged.push(id);
                    }
                }
                for (const id of available) {
                    if (!seen.has(id)) {
                        seen.add(id);
                        merged.push(id);
                    }
                }
                return merged;
            }

            function sortByProviderOrder(items, order) {
                const available = items.map((item) => item.id);
                const mergedOrder = mergeProviderOrder(order, available);
                const indexByID = new Map(mergedOrder.map((id, index) => [id, index]));
                return items.sort((left, right) => {
                    const leftOrder = indexByID.has(left.id) ? indexByID.get(left.id) : Number.MAX_SAFE_INTEGER;
                    const rightOrder = indexByID.has(right.id) ? indexByID.get(right.id) : Number.MAX_SAFE_INTEGER;
                    if (leftOrder !== rightOrder) {
                        return leftOrder - rightOrder;
                    }
                    return String(left.label || "").localeCompare(String(right.label || ""));
                });
            }

            function readStoredStatusDisplay() {
                try {
                    const raw = localStorage.getItem(STATUS_STORAGE_KEY);
                    return raw ? normalizeStatusDisplay(JSON.parse(raw)) : null;
                } catch (error) {
                    return null;
                }
            }

            function writeStoredStatusDisplay(statusDisplay) {
                try {
                    localStorage.setItem(STATUS_STORAGE_KEY, JSON.stringify(normalizeStatusDisplay(statusDisplay)));
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            function readStoredViewMode() {
                try {
                    const raw = localStorage.getItem(VIEW_STORAGE_KEY);
                    return raw ? normalizeView(raw) : "";
                } catch (error) {
                    return "";
                }
            }

            function writeStoredViewMode(view) {
                try {
                    localStorage.setItem(VIEW_STORAGE_KEY, normalizeView(view));
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            function readStoredProviderOrder() {
                try {
                    const raw = localStorage.getItem(ORDER_STORAGE_KEY);
                    if (!raw) {
                        return [];
                    }
                    return normalizeStringList(JSON.parse(raw));
                } catch (error) {
                    return [];
                }
            }

            function writeStoredProviderOrder(order) {
                try {
                    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(normalizeStringList(order)));
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            function readStoredThemeMode() {
                try {
                    const raw = localStorage.getItem(THEME_STORAGE_KEY);
                    return raw ? normalizeTheme(raw) : "";
                } catch (error) {
                    return "";
                }
            }

            function writeStoredThemeMode(mode) {
                try {
                    localStorage.setItem(THEME_STORAGE_KEY, normalizeTheme(mode));
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            // isRenderableProviderCard checks the nested shape the renderer
            // dereferences. A version-1 entry such as providers:[null] is
            // valid JSON but throws on item.id during the first sort, so the
            // cache must reject it before any render.
            function isRenderableProviderCard(provider) {
                return provider !== null && typeof provider === "object" && !Array.isArray(provider)
                    && typeof provider.id === "string" && provider.id !== ""
                    && Array.isArray(provider.quotas)
                    && provider.quotas.every((quota) => quota !== null && typeof quota === "object" && !Array.isArray(quota));
            }

            // A provider with an empty quota list is legitimate; a missing or
            // null quota list is not (the server always emits an array).
            function isRenderableSnapshot(snapshot) {
                return snapshot !== null && typeof snapshot === "object" && !Array.isArray(snapshot)
                    && Array.isArray(snapshot.providers)
                    && snapshot.providers.every(isRenderableProviderCard);
            }

            // readCachedSnapshot returns the last successful summary, or null
            // when there is none, it is corrupt, or it was written by a
            // different cache version. A bad entry is cleared so it cannot keep
            // failing on every open.
            function readCachedSnapshot() {
                let raw;
                try {
                    raw = localStorage.getItem(SNAPSHOT_CACHE_KEY);
                } catch (error) {
                    return null;
                }
                if (!raw) {
                    return null;
                }
                let parsed;
                try {
                    parsed = JSON.parse(raw);
                } catch (error) {
                    clearCachedSnapshot();
                    return null;
                }
                const snapshot = parsed && parsed.snapshot;
                if (!parsed || parsed.version !== SNAPSHOT_CACHE_VERSION
                    || !isRenderableSnapshot(snapshot)) {
                    clearCachedSnapshot();
                    return null;
                }
                return snapshot;
            }

            function writeCachedSnapshot(snapshot) {
                if (!isRenderableSnapshot(snapshot)) {
                    return;
                }
                try {
                    localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify({
                        version: SNAPSHOT_CACHE_VERSION,
                        savedAt: new Date().toISOString(),
                        snapshot
                    }));
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            function clearCachedSnapshot() {
                try {
                    localStorage.removeItem(SNAPSHOT_CACHE_KEY);
                } catch (error) {
                    // Ignore local storage errors inside the popover.
                }
            }

            // restoreCachedSnapshot paints the last-known data before the first
            // fetch. It never replaces data already in memory, so a slow open
            // cannot roll a fresher render back to an older snapshot.
            function restoreCachedSnapshot() {
                if (state.snapshot) {
                    return;
                }
                const cached = readCachedSnapshot();
                if (!cached) {
                    return;
                }
                state.snapshot = cached;
                state.loading = false;
            }

            // restoreCachedSnapshotSafely is the startup path: a cache entry
            // that passes structural validation can still fail to render. If
            // it does, drop the entry and reset to the empty loading state so
            // initialization can fetch instead of wedging every open.
            function restoreCachedSnapshotSafely() {
                restoreCachedSnapshot();
                if (!state.snapshot) {
                    return;
                }
                try {
                    render();
                } catch (error) {
                    clearCachedSnapshot();
                    state.snapshot = null;
                    state.loading = true;
                    try {
                        render();
                    } catch (ignored) {
                        // Normal initialization below still fetches.
                    }
                }
            }

            function resolveThemeMode() {
                const draft = state.settingsOpen && state.draft ? state.draft : state.preferences;
                return normalizeTheme(draft && draft.theme);
            }

            function applyTheme() {
                const mode = resolveThemeMode();
                const root = document.documentElement;
                const effective = mode === "system" ? (state.systemPrefersDark ? "dark" : "light") : mode;
                root.setAttribute("data-theme", effective);
                root.style.colorScheme = effective;
                // Tell a native host the page's effective theme so it can match
                // its own background layers, even when onWatch's theme differs
                // from the OS. Hosts without the channel ignore this.
                sendNativeAction({ action: "theme", theme: effective });
            }

            function queueResizeReport() {
                if (resizeFrame) {
                    window.cancelAnimationFrame(resizeFrame);
                }
                if (resizeTimer) {
                    window.clearTimeout(resizeTimer);
                    resizeTimer = 0;
                }
                resizeFrame = window.requestAnimationFrame(() => {
                    resizeFrame = 0;
                    reportPreferredHeight();
                    resizeTimer = window.setTimeout(() => {
                        resizeTimer = 0;
                        reportPreferredHeight();
                    }, 48);
                });
            }

            function measuredGapY(element) {
                if (!(element instanceof HTMLElement)) {
                    return 0;
                }
                const styles = window.getComputedStyle(element);
                const gap = parseFloat(styles.rowGap || styles.gap || "0");
                return Number.isFinite(gap) ? gap : 0;
            }

            function measuredPaddingY(element) {
                if (!(element instanceof HTMLElement)) {
                    return 0;
                }
                const styles = window.getComputedStyle(element);
                const top = parseFloat(styles.paddingTop || "0");
                const bottom = parseFloat(styles.paddingBottom || "0");
                return (Number.isFinite(top) ? top : 0) + (Number.isFinite(bottom) ? bottom : 0);
            }

            function measuredScrollableHeight(element) {
                if (!(element instanceof HTMLElement)) {
                    return 0;
                }
                const clientHeight = Math.ceil(element.clientHeight || 0);
                const scrollHeight = Math.ceil(element.scrollHeight || 0);
                const offsetHeight = Math.ceil(element.offsetHeight || 0);
                // Children are positioned against their nearest offsetParent (the
                // shell), so child.offsetTop includes the header and would be
                // counted twice once the header height is added back. Measure the
                // bottom edge relative to this element's own top instead.
                const elementTop = element.getBoundingClientRect().top;
                const padBottom = parseFloat(window.getComputedStyle(element).paddingBottom || "0") || 0;
                let contentHeight = 0;
                for (const child of element.children) {
                    if (child instanceof HTMLElement) {
                        contentHeight = Math.max(contentHeight, Math.ceil(child.getBoundingClientRect().bottom - elementTop));
                    }
                }
                contentHeight += padBottom;
                if (scrollHeight > clientHeight + 1) {
                    return Math.max(scrollHeight, contentHeight);
                }
                return Math.max(contentHeight, offsetHeight && scrollHeight === 0 ? offsetHeight : 0);
            }

            function preferredResizeFloor() {
                // A single sensible minimum for every layout: header, one card
                // and the footer. Anything larger would leave empty space below
                // the last card when a provider list is short.
                return 140;
            }

            function measuredContentHeight() {
                if (state.settingsOpen) {
                    return (settingsHeader instanceof HTMLElement ? settingsHeader.offsetHeight : 0)
                        + measuredScrollableHeight(settingsBody)
                        + (settingsFooter instanceof HTMLElement ? settingsFooter.offsetHeight : 0);
                }
                return (header instanceof HTMLElement ? header.offsetHeight : 0)
                    + measuredScrollableHeight(body)
                    + (footer instanceof HTMLElement ? footer.offsetHeight : 0)
                    + measuredPaddingY(shell)
                    + (measuredGapY(shell) * 2);
            }

            function preferredResizeCeiling() {
                // Mirror the native clamp: never grow past the built-in ceiling or
                // the screen's visible height minus a small margin.
                let ceiling = 720;
                const screenHeight = Number(window.screen && (window.screen.availHeight || window.screen.height));
                if (Number.isFinite(screenHeight) && screenHeight > 0) {
                    ceiling = Math.min(ceiling, Math.floor(screenHeight) - 24);
                }
                return Math.max(preferredResizeFloor(), ceiling);
            }

            // True once a report has actually reached a host channel. Until then
            // the 2px debounce is disabled, because a report that fires before
            // the native bridge / iframe parent listener is ready would be lost
            // and a same-height retry would be suppressed forever.
            let resizeReportDelivered = false;

            function resizeHostPresent() {
                return !!(nativeHandler("onwatchResize") || (window.parent && window.parent !== window));
            }

            function reportPreferredHeight() {
                const measured = Math.ceil(measuredContentHeight());
                const height = Math.max(preferredResizeFloor(), Math.min(preferredResizeCeiling(), measured));
                // Debounce: a sub-2px change is layout noise, not a real resize.
                // Skipped until the first report has been delivered, so a report
                // lost to a not-yet-ready host is retried on the next signal.
                if (resizeReportDelivered && lastReportedHeight !== null && Math.abs(height - lastReportedHeight) < 2) {
                    return;
                }
                lastReportedHeight = height;
                const payload = { type: "resize", height };
                window.postMessage(payload, "*");
                if (window.parent && window.parent !== window) {
                    window.parent.postMessage(payload, "*");
                }
                const resizeHandler = nativeHandler("onwatchResize");
                if (resizeHandler) {
                    resizeHandler.postMessage({ height });
                }
                // Consider the report delivered only when a host channel exists.
                // A bare window.postMessage with no listener is not delivery.
                if (resizeHostPresent()) {
                    resizeReportDelivered = true;
                }
            }

            function ensureMultiProviderSelection() {
                if (!state.draft || state.draft.status_display.mode !== "multi_provider") {
                    return;
                }
                const options = selectableStatusQuotaOptions();
                const validKeys = new Set(options.map((option) => statusSelectionKey(option)));
                let selections = normalizeStatusSelections(state.draft.status_display.selected_quotas)
                    .filter((selection) => validKeys.has(statusSelectionKey(selection)));
                if (selections.length === 0) {
                    selections = options.slice(0, 3).map((option) => ({
                        provider_id: option.provider_id,
                        quota_key: option.quota_key
                    }));
                }
                state.draft.status_display.selected_quotas = selections.slice(0, 3);
            }

            function providerOptionByID(id) {
                return state.providerOptions.find((provider) => provider.id === id) || null;
            }

            function selectableStatusQuotaOptions() {
                const draft = state.draft || state.preferences;
                const visible = normalizeStringList(draft.visible_providers);
                const showAll = visible.length === 0;
                return orderedProviderOptions()
                    .filter((provider) => showAll || visible.includes(provider.id))
                    .flatMap((provider) => (Array.isArray(provider.quotas) ? provider.quotas : []).map((quota) => ({
                        provider_id: provider.id,
                        provider_label: provider.label,
                        quota_key: quota.key,
                        quota_label: quota.label,
                        base_provider: provider.base_provider
                    })));
            }

            function statusSelectionKey(selection) {
                const providerID = String(selection && selection.provider_id ? selection.provider_id : "").trim();
                const quotaKey = String(selection && selection.quota_key ? selection.quota_key : "").trim();
                return `${providerID}::${quotaKey}`;
            }

            function parseStatusSelectionValue(value) {
                const parts = String(value || "").split("::");
                return {
                    provider_id: parts[0] || "",
                    quota_key: parts[1] || ""
                };
            }

            function statusDisplayPreview(snapshot, preferences) {
                const display = preferences && preferences.status_display ? preferences.status_display : { mode: "multi_provider", selected_quotas: [] };
                if (display.mode === "critical_count") {
                    return `✦ ${aggregateAlertCount(snapshot)} ⚠`;
                }
                if (display.mode === "icon_only") {
                    return "✦";
                }
                const parts = multiProviderPreviewParts(snapshot, display);
                return parts.length > 0 ? `✦ ${parts.join("·")}` : "✦ Select up to 3 quotas";
            }

            function multiProviderPreviewParts(snapshot, display) {
                if (!snapshot || !Array.isArray(snapshot.providers)) {
                    return [];
                }
                return normalizeStatusSelections(display && display.selected_quotas)
                    .map((selection) => {
                        const provider = snapshot.providers.find((item) => item.id === selection.provider_id) || null;
                        if (!provider) {
                            return "";
                        }
                        const quota = Array.isArray(provider.quotas)
                            ? provider.quotas.find((item) => item.key === selection.quota_key)
                            : null;
                        const percent = quota ? quota.percent : provider.highest_percent;
                        return `${Math.round(clampPercent(percent))}%`;
                    })
                    .filter(Boolean);
            }

            function providerIconClass(provider) {
                const base = String(provider && (provider.base_provider || provider.baseProvider || provider.id) || "").split(":")[0];
                switch (base) {
                case "anthropic":
                    return "provider-icon-anthropic";
                case "codex":
                    return "provider-icon-codex";
                case "minimax":
                    return "provider-icon-minimax";
                case "copilot":
                    return "provider-icon-copilot";
                case "antigravity":
                    return "provider-icon-antigravity";
                case "gemini":
                    return "provider-icon-gemini";
                case "zai":
                    return "provider-icon-zai";
                case "synthetic":
                    return "provider-icon-synthetic";
                case "grok":
                    return "provider-icon-grok";
                case "kimi":
                    return "provider-icon-kimi";
                case "mistral":
 return "provider-icon-mistral";
 case "opencode":
                    return "provider-icon-opencode";
                case "ollama":
                    return "provider-icon-ollama";
                case "muse":
                    return "provider-icon-muse";
                case "commandcode":
                    return "provider-icon-commandcode";
                case "zenmux":
                    return "provider-icon-zenmux";
                case "alibaba":
                    return "provider-icon-alibaba";
                case "moonshot":
                    return "provider-icon-moonshot";
                case "deepseek":
                    return "provider-icon-deepseek";
                default:
                    return "provider-icon-openai";
                }
            }

            function aggregateAlertCount(snapshot) {
                if (!snapshot || !snapshot.aggregate) {
                    return 0;
                }
                return Number(snapshot.aggregate.warning_count || 0) + Number(snapshot.aggregate.critical_count || 0);
            }

            function detailedMeta(quota) {
                const meta = [];
                if (Number.isFinite(Number(quota.current_rate)) && Number(quota.current_rate) > 0) {
                    meta.push(`Rate: ${formatRate(quota.current_rate)}/hr`);
                }
                if (Number.isFinite(Number(quota.projected_value)) && Number(quota.projected_value) > 0) {
                    meta.push(`Projected: ${Math.round(clampPercent(quota.projected_value))}%`);
                }
                const usage = usageSummary(quota);
                if (usage) {
                    meta.push(usage);
                }
                const absoluteReset = formatAbsoluteReset(quota.reset_at);
                if (absoluteReset !== "--") {
                    meta.push(absoluteReset);
                }
                if (meta.length === 0) {
                    meta.push(`Reset: ${compactResetLabel(quota)}`);
                }
                return meta;
            }

            function formatUsd(value) {
                return value > 0 && value < 0.01 ? value.toFixed(3) : value.toFixed(2);
            }

            // quotaStatusNote renders the provider's raw window status as a
            // tooltip suffix. Empty for a healthy ("ok") or absent status so
            // normal quotas stay uncluttered; an unknown value is shown as-is.
            function quotaStatusNote(quota) {
                const label = quota.status_label;
                if (!label || String(label).toLowerCase() === "ok") return "";
                return ` - ${label}`;
            }

            function usageSummary(quota) {
                // Percent-only quotas (OpenCode key mode) report a bare percent
                // with a synthetic limit of 100. Showing "8/100 used" would be a
                // fake fraction, so no usage line is drawn: the ring already
                // carries the percent, exactly as for a quota with no used/limit.
                if (quota.percent_only) {
                    return "";
                }
                const limit = Number(quota.limit);
                const used = Number(quota.used);
                if (Number.isFinite(limit) && limit > 0 && Number.isFinite(used) && used >= 0) {
                    if (quota.format === "currency") {
                        if (quota.currency && quota.currency !== "USD") {
 try {const fmt=new Intl.NumberFormat(undefined,{style:"currency",currency:quota.currency});return `${fmt.format(used)}/${fmt.format(limit)}`;} catch {return `${formatUsd(used)}/${formatUsd(limit)} ${quota.currency}`;}
 }
 return `$${formatUsd(used)}/$${formatUsd(limit)}`;
                    }
                    if (quota.format === "credits") {
                        return `${formatCredits(used)}/${formatCredits(limit)} cr`;
                    }
                    return `${Math.round(used)}/${Math.round(limit)}`;
                }
                return "";
            }

            function formatCredits(value) {
                const numeric = Number(value);
                if (!Number.isFinite(numeric)) {
                    return "0.00";
                }
                return numeric.toFixed(2);
            }

            function formatRate(value) {
                const numeric = Number(value);
                if (!Number.isFinite(numeric) || numeric <= 0) {
                    return "0";
                }
                const digits = numeric < 10 ? 2 : numeric < 100 ? 1 : 0;
                return new Intl.NumberFormat("en-US", {
                    minimumFractionDigits: digits,
                    maximumFractionDigits: digits
                }).format(numeric);
            }

            function formatAbsoluteReset(value) {
                const text = String(value || "").trim();
                if (!text) {
                    return "--";
                }
                const date = new Date(text);
                if (Number.isNaN(date.getTime())) {
                    return text;
                }
                return new Intl.DateTimeFormat("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit"
                }).format(date);
            }

            function compactUpdatedLabel(value) {
                const label = compactTimeLabel(value);
                return label === "0m" ? "now" : label;
            }

            // ageLabelFromTimestamp renders an age from a raw RFC3339 timestamp
            // against this client's wall clock, so it keeps counting up even when
            // the daemon is unreachable. Falls back to the server's pre-rendered
            // string when no timestamp is available.
            function ageLabelFromTimestamp(raw, fallback) {
                if (!raw) {
                    return compactUpdatedLabel(fallback);
                }
                const then = Date.parse(raw);
                // Reject unparseable, non-positive, and absurdly old timestamps.
                // A zero time.Time serializes as 0001-01-01, which would read as
                // hundreds of thousands of days; fall back instead.
                const minValid = Date.UTC(2000, 0, 1);
                if (!Number.isFinite(then) || then <= 0 || then < minValid) {
                    return compactUpdatedLabel(fallback);
                }
                const seconds = Math.max(0, (Date.now() - then) / 1000);
                if (seconds < 60) {
                    return "now";
                }
                if (seconds < 3600) {
                    return Math.floor(seconds / 60) + "m";
                }
                if (seconds < 86400) {
                    return Math.floor(seconds / 3600) + "h";
                }
                return Math.floor(seconds / 86400) + "d";
            }

            // providerAgeLabel counts from the provider's own last successful
            // data time (updated_at_time), not the snapshot build time.
            function providerAgeLabel(provider) {
                if (!provider) {
                    return "--";
                }
                return ageLabelFromTimestamp(provider.updated_at_time || provider.updatedAtTime, provider.updated_at);
            }

            function compactResetLabel(quota) {
                return compactTimeLabel(quota.time_until_reset || quota.reset_at);
            }

            function compactTimeLabel(value) {
                const text = String(value || "").trim();
                if (!text) {
                    return "--";
                }
                const normalized = text
                    .replace(/\s+ago$/i, "")
                    .replace(/\s+minutes?$/i, "m")
                    .replace(/\s+hours?$/i, "h")
                    .replace(/\s+days?$/i, "d")
                    .replace(/\s+day$/i, "d")
                    .replace(/\s+hour$/i, "h")
                    .replace(/\s+minute$/i, "m");
                if (normalized.toLowerCase() === "just now" || normalized === "0m") {
                    return "now";
                }
                return normalized;
            }

            // quotaLabelSemantic maps a quota's key/label to a known short name,
            // or "" when nothing matches. Shared by the truncating compact label
            // and the wrapping full label so both agree on the wording.
            function quotaLabelSemantic(label, key) {
                const source = `${String(key || "").toLowerCase()} ${String(label || "").toLowerCase()}`;
                if (source.includes("weekly sonnet") || source.includes("weekly_sonnet")) {
                    return "Wkly Son";
                }
                if (source.includes("weekly all-model") || source.includes("weekly all") || source.includes("weekly_all-model") || source.includes("seven_day")) {
                    return "Wkly All";
                }
                if (source.includes("5-hour") || source.includes("5-hour_limit") || source.includes("five_hour")) {
                    return "5hr";
                }
                if (source.includes("review")) {
                    return "Review";
                }
                if (source.includes("claude + gpt") || source.includes("claude_+_gpt")) {
                    return "Cl+GPT";
                }
                if (source.includes("3.1 flash lite") || source.includes("3.1_flash_lite")) {
                    return "3.1 FLite";
                }
                if (source.includes("2.5 flash lite") || source.includes("2.5_flash_lite") || source.includes("2.5-flash-lite")) {
                    return "2.5 FLite";
                }
                if (source.includes("3 flash") || source.includes("3-flash")) {
                    return "3 Flash";
                }
                if (source.includes("2.5 flash") || source.includes("2.5-flash")) {
                    return "2.5 Flash";
                }
                if (source.includes("3 pro") || source.includes("3-pro")) {
                    return "3 Pro";
                }
                if (source.includes("2.5 pro") || source.includes("2.5-pro")) {
                    return "2.5 Pro";
                }
                if (source.includes("gemini flash lite") || source.includes("gemini_flash_lite")) {
                    return "F Lite";
                }
                if (source.includes("gemini flash")) {
                    return "Flash";
                }
                if (source.includes("gemini pro")) {
                    return "Pro";
                }
                if (source.includes("wkly coding") || source.includes("wkly_coding") || source.includes("weekly_minimax coding") || source.includes("weekly all")) {
                    return "Wkly Coding";
                }
                if (source.includes("wkly image") || source.includes("wkly_image") || source.includes("weekly_image") || source.includes("weekly image")) {
                    return "Wkly Image";
                }
                if (source.includes("wkly music") || source.includes("wkly_music") || source.includes("weekly_music") || source.includes("weekly music")) {
                    return "Wkly Music";
                }
                if (source.includes("wkly speech") || source.includes("wkly_speech") || source.includes("weekly_speech") || source.includes("weekly speech")) {
                    return "Wkly Speech";
                }
                if (source.includes("coding")) {
                    return "Coding";
                }
                if (source.includes("image")) {
                    return "Image";
                }
                if (source.includes("music")) {
                    return "Music";
                }
                if (source.includes("speech")) {
                    return "Speech";
                }
                if (source.includes("subscription")) {
                    return "Sub";
                }
                if (source.includes("search")) {
                    return "Search";
                }
                if (source.includes("toolcall") || source.includes("tool call")) {
                    return "Tools";
                }
                if (source.includes("completions")) {
                    return "Comp";
                }
                if (source.includes("tokens")) {
                    return "Tok";
                }
                if (source.includes("requests")) {
                    return "Req";
                }
                return "";
            }

            function compactQuotaLabel(label, key) {
                const semantic = quotaLabelSemantic(label, key);
                if (semantic) {
                    return semantic;
                }
                const text = String(label || key || "Quota").trim();
                return text.length > 10 ? text.slice(0, 10) : text;
            }

            // fullQuotaLabel is the wrapping tile label: it keeps the semantic
            // short names but never hard-truncates, so "Weekly Credits" and
            // "Gemini Weekly" read in full. Claude + GPT windows keep their
            // window suffix ("Cl+GPT Weekly").
            function fullQuotaLabel(quota) {
                const label = String(quota && quota.label || "").trim();
                const key = String(quota && quota.key || "");
                const source = `${key.toLowerCase()} ${label.toLowerCase()}`;
                if (source.includes("claude + gpt") || source.includes("claude_+_gpt")) {
                    return label.replace(/claude\s*\+\s*gpt/i, "Cl+GPT");
                }
                const semantic = quotaLabelSemantic(label, key);
                if (semantic) {
                    return semantic;
                }
                return label || key || "Quota";
            }

            function compactProviderName(label) {
                const text = String(label || "").trim();
                if (text.startsWith("Anthropic")) {
                    return "Anth";
                }
                if (text.startsWith("Synthetic")) {
                    return "Synth";
                }
                if (text.startsWith("Copilot")) {
                    return "Cop";
                }
                if (text.startsWith("Antigravity")) {
                    return "Anti";
                }
                if (text.startsWith("MiniMax")) {
                    return "Mini";
                }
                if (text.startsWith("Gemini")) {
                    return "Gem";
                }
                if (text.startsWith("Z.ai")) {
                    return "Zai";
                }
                if (text.startsWith("Codex -")) {
                    return text.replace("Codex -", "").trim().slice(0, 5) || "Codex";
                }
                return text.slice(0, 5) || "Prov";
            }

            function normalizeView(value) {
                return VIEW_ORDER.includes(value) ? value : "standard";
            }

            function normalizeTheme(value) {
                const normalized = String(value || "").trim().toLowerCase();
                return THEME_MODES.includes(normalized) ? normalized : "system";
            }

            function nextView(current) {
                const index = VIEW_ORDER.indexOf(normalizeView(current));
                return VIEW_ORDER[(index + 1) % VIEW_ORDER.length];
            }

            function viewCode(view) {
                if (view === "minimal") {
                    return "Minimal";
                }
                if (view === "detailed") {
                    return "Detail";
                }
                return "Default";
            }

            function clampPercent(value) {
                const numeric = Number(value || 0);
                if (Number.isNaN(numeric)) {
                    return 0;
                }
                return Math.max(0, Math.min(100, numeric));
            }

            // updateAgeLabels refreshes every provider age label from its
            // recorded timestamp without rebuilding the DOM, so a long-lived
            // popover (or one whose daemon is unreachable) keeps counting up
            // without a repaint.
            function updateAgeLabels() {
                // Staleness is re-evaluated locally on every tick from the
                // recorded capture time and stale_after_seconds. That is what
                // turns a card stale while the daemon is unreachable, when no
                // new snapshot can arrive. If any card crossed the threshold,
                // re-render once so the dot ring and stale tooltips match; the
                // numbers themselves never change here.
                let staleChanged = false;
                document.querySelectorAll(".provider-status[data-updated-at]").forEach((el) => {
                    const raw = el.getAttribute("data-updated-at") || "";
                    if (!raw) {
                        return;
                    }
                    const was = el.querySelector(".provider-status-dot.is-stale") !== null;
                    const stale = providerStaleFromAttributes(raw, el.getAttribute("data-stale-after"), el.getAttribute("data-stale-checked-at"));
                    if (was !== stale) {
                        staleChanged = true;
                    }
                });
                if (staleChanged) {
                    render();
                    return;
                }
                document.querySelectorAll(".provider-updated[data-updated-at]").forEach((el) => {
                    const raw = el.getAttribute("data-updated-at") || "";
                    const fallback = el.getAttribute("data-updated-fallback") || "";
                    if (!raw) {
                        return;
                    }
                    const text = ageLabelFromTimestamp(raw, fallback);
                    el.textContent = text;
                    // Keep the stale tooltip's age phrase current while it is
                    // hovered, without rebuilding the DOM.
                    const wrapper = el.closest(".provider-age");
                    const tip = wrapper && wrapper.querySelector(".provider-status-tip");
                    if (tip) {
                        tip.textContent = staleTooltipText(raw, text, wrapper.getAttribute("data-stale-tooltip") || "");
                    }
                });
                // Dot tooltips carry the same age phrase for stale cards.
                document.querySelectorAll(".provider-status-dot.is-stale").forEach((dot) => {
                    const status = dot.closest(".provider-status");
                    if (!status) {
                        return;
                    }
                    const tip = status.querySelector(".provider-status-tip");
                    if (!tip) {
                        return;
                    }
                    const existing = tip.textContent || "";
                    if (!/^(Last updated |no update in )/.test(existing)) {
                        // Attention wording wins; do not overwrite it.
                        return;
                    }
                    const raw = status.getAttribute("data-updated-at") || "";
                    tip.textContent = staleTooltipText(raw, ageLabelFromTimestamp(raw, ""), existing);
                });
                if (state.snapshot) {
                    headerUpdated.textContent = ageLabelFromTimestamp(
                        state.snapshot.latest_at,
                        state.snapshot.updated_ago
                    );
                }
                // Peak chips share the 30s age ticker: exact countdown from the
                // page clock, no fetch.
                if (window.OnWatchPeak) {
                    window.OnWatchPeak.refreshPeakChips();
                }
            }

            // providerStaleFromAttributes is the DOM-only staleness check used
            // by the ticker (matches providerStaleNow without a card object).
            // checkedAt, when non-empty, is stale_checked_at and wins; raw is
            // updated_at_time, the fallback.
            function providerStaleFromAttributes(raw, staleAfter, checkedAt) {
                const after = Number(staleAfter || 0);
                const source = checkedAt || raw;
                if (!(after > 0) || !source) {
                    return false;
                }
                const then = Date.parse(source);
                if (!Number.isFinite(then) || then <= 0) {
                    return false;
                }
                return (Date.now() - then) / 1000 > after;
            }

            // staleTooltipText refreshes the age inside an existing stale
            // tooltip while keeping its original reason suffix.
            function staleTooltipText(raw, currentLabel, existing) {
                const suffixMatch = String(existing || "").match(/ - (.+)$/);
                if (!suffixMatch) {
                    // Generic reason ("no update in 14m"): rebuild from the age.
                    const age = currentLabel === "now" ? "0m" : currentLabel;
                    return "no update in " + age;
                }
                const ageText = currentLabel === "now" ? "just now" : currentLabel + " ago";
                return "Last updated " + ageText + " - " + suffixMatch[1];
            }

            function resetRefreshTimer() {
                if (refreshTimer) {
                    window.clearInterval(refreshTimer);
                }
                refreshTimer = window.setInterval(() => {
                    void loadSnapshot();
                }, Math.max(Number(state.preferences.refresh_seconds) || 60, 10) * 1000);
                // Age labels are computed from client wall-clock time, so they
                // must be refreshed between fetches: that is what lets them keep
                // counting up when the daemon is unreachable and the fetch above
                // fails. Update the text in place (no re-render, no flash) and
                // make no API calls.
                if (ageTickTimer) {
                    window.clearInterval(ageTickTimer);
                }
                ageTickTimer = window.setInterval(updateAgeLabels, 30000);
                // Peak chips count down on the same cadence with no API call.
                // The popover uses the chip's child tooltip; the dashboard's
                // floating-tip helper is not initialized here to avoid two.
                if (window.OnWatchPeak) {
                    window.OnWatchPeak.refreshPeakChips();
                }
            }

            function escapeHTML(value) {
                return String(value == null ? "" : value)
                    .replaceAll("&", "&amp;")
                    .replaceAll("<", "&lt;")
                    .replaceAll(">", "&gt;")
                    .replaceAll("\"", "&quot;")
                    .replaceAll("'", "&#39;");
            }

            // Start last, after every top-level binding in this IIFE has been
            // evaluated. init() renders before it fetches, and render() and the
            // snapshot-restore path touch bindings declared further down (for
            // example the snapshot generation counters). Calling it earlier
            // threw a temporal-dead-zone ReferenceError and left the popover
            // stuck on "Loading".
            init();
        })();
