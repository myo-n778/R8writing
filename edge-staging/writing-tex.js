    const SHARED = window.ScienceShared || {};
    const GAS_URL=writingEdge.origin; const SPREADSHEET_URL="/d/lab-staging/";
    const SPREADSHEET_ID = (SPREADSHEET_URL.match(/\/d\/([^/]+)/) || [])[1] || "";
    const normalizeUserName = SHARED.normalizeUserName || ((name) => name ? name.normalize("NFKC").trim() : "");

    let writingProblems = [];
    let problemCacheTime = 0;
    let problemCacheWarning = "";
    let readingState = "";
    let readingCancelRevision = 0;
    let historyReadRequest = null;
    let selectedProblem = null;
    let selectedSubjectFilter = "all";
    let selectedUnitFilter = "all";
    let selectedSearchQuery = "";
    let featuredOnly = false;
    let syncSubmitting = false;
    let syncRequest = null;
    let syncedUserId = "";
    let writingConfig = { writingAiEnabled: false, writingMaxChars: 300, writingModel: "gpt-5.6-luna", writingMaxAttemptsPerProblem: 3 };
    let usage = {};
    let writingHistory = [];
    let historyVisibleCount = 5;
    let adminData = null;
    let adminPassword = "";
    let adminActiveTab = "class";
    let libraryGradeOverride = "";
    let gradeTapCount = 0;
    let lastGradeTapAt = 0;
    let adminFooterTapCount = 0;
    let speechRecognition = null;
    let isVoiceInputActive = false;
    let voiceStopRequested = false;
    let feedbackButtonLockedUntil = 0;
    let feedbackButtonLockTimer = null;
    let feedbackSubmitting = false;
    let feedbackActivityLabel = "";
    let feedbackClock = null;
    function updateFeedbackClock() {
      const activity = el("feedback-activity");
      activity.hidden = !feedbackSubmitting;
      if (!feedbackSubmitting) {
        clearInterval(feedbackClock);
        feedbackClock = null;
        return;
      }
      activity.firstElementChild.textContent = feedbackActivityLabel;
      if (feedbackClock !== null) return;
      const start = Date.now();
      const tick = () => {
        const seconds = Math.max(0, Math.floor((Date.now() - start) / 1000));
        activity.lastElementChild.textContent = "経過 " + (seconds < 60 ? seconds + "秒" : Math.floor(seconds / 60) + "分" + String(seconds % 60).padStart(2, "0") + "秒");
      };
      tick();
      feedbackClock = setInterval(tick, 1000);
    }
    let feedbackRevision = 0;
    let recentFeedbackSignature = "";
    let recentFeedbackSignatureAt = 0;
    let lastSuccessfulFeedbackByProblem = {};
    let lastClearedAnswer = null;
    let pasteStatusByProblem = {};
    let profileSaved = false;
    let savedProfileFields = null;
    let savedProfileUserId = "";
    let profileEditing = false;
    let syncedIdentity = null;
    let serverPendingSubmissions = [];
    let pendingRetryKey = "";
    const IDENTITY_VERSION = "code102-v2";
    const DRAFT_STORAGE_PREFIX = "writingFeedbackDraft:";
    const draftSessions = new Map();
    let activeDraft = null;
    const preferenceStorage = {
      getItem(key) { try { return writingEdge.localStorage.getItem(key); } catch (err) { return null; } },
      setItem(key, value) { try { writingEdge.localStorage.setItem(key, value); return true; } catch (err) { return false; } },
      removeItem(key) { try { writingEdge.localStorage.removeItem(key); } catch (err) { /* Keep this session usable. */ } }
    };
    const FEEDBACK_LEVELS = ["中学生", "高校生", "先生"];
    const THEMES = {
      modeA: { bg: "#0f172a", panel: "rgba(30, 41, 59, 0.85)", accent: "#6366f1", text: "#f8fafc" },
      modeB: { bg: "#064e3b", panel: "rgba(6, 78, 59, 0.8)", accent: "#10b981", text: "#ecfdf5" },
      modeC: { bg: "#450a0a", panel: "rgba(127, 29, 29, 0.7)", accent: "#f43f5e", text: "#fff1f2" },
      modeD: { bg: "#312e81", panel: "rgba(49, 46, 129, 0.82)", accent: "#818cf8", text: "#eef2ff" },
      modeFS: { bg: "#101018", bgMid: "#302014", bgEnd: "#281408", panel: "rgba(48, 32, 20, 0.92)", accent: "#ec7430", text: "#fff7ed" },
      modeWhite: { bg: "#f7fafc", panel: "#ffffff", accent: "#00796e", text: "#10223b", label: "ホワイト" }
    };
    const FONT_SIZE_MODES = ["small", "standard", "large", "xlarge"];
    const FONT_SIZE_STORAGE_KEY = "writing_font_size_mode";
    const VOICE_MANUAL_STOP_STORAGE_KEY = "writing_voice_manual_stop";

    const el = (id) => document.getElementById(id);
    function normalizeUserStage(value) {
      const s = String(value || "").trim().toUpperCase();
      if (s === "H" || /^高/.test(s)) return "H";
      return "M";
    }

    function normalizeUserGradeValue(value) {
      const s = String(value || "").trim();
      const match = s.match(/[1-3]/);
      return match ? match[0] : "2";
    }

    function ensureUserGradeControls() {
      const stage = normalizeUserStage(el("user-stage").value || preferenceStorage.getItem("ethics_user_stage") || "M");
      const grade = normalizeUserGradeValue(el("user-grade").value || preferenceStorage.getItem("ethics_user_grade") || "2");
      el("user-stage").value = stage;
      el("user-grade").value = grade;
      return `${stage}${grade}`;
    }

    const userSchoolCode = () => ensureUserGradeControls();
    const userId=()=>writingEdge.userId, teacher34UserId=()=>"", fixedStudentCode=userId;
    function profileFields() {
      return ["user-stage", "user-grade", "user-class", "user-number", "user-name"].map(id => el(id).value);
    }
    function restoreProfileFields() {
      if (savedProfileFields) ["user-stage", "user-grade", "user-class", "user-number", "user-name"].forEach((id, i) => { el(id).value = savedProfileFields[i]; });
    }
    function identityPayload(uid=userId()){return {identityVersion:IDENTITY_VERSION,studentCode:uid};}
    const isProfileFieldsComplete = () => el("user-stage").value && el("user-grade").value && el("user-class").value.trim() && el("user-number").value.trim() &&
      (userSchoolCode() === "M2" || normalizeUserName(el("user-name").value));
    const isProfileReady = () => profileSaved && isProfileFieldsComplete() && !!userId();

    function updateProfileMode() {
      const ready = isProfileReady();
      el("user-name").placeholder = userSchoolCode() === "M2" ? "名前（任意）" : "名前";
      el("profile-view").classList.toggle("hidden", !ready || profileEditing);
      el("profile-view").classList.toggle("flex", ready && !profileEditing);
      el("profile-edit").classList.toggle("hidden", ready && !profileEditing);
      if (ready) {
        el("active-user-display").textContent = `${userSchoolCode()}-${el("user-class").value.trim()}-${el("user-number").value.trim()} ${normalizeUserName(el("user-name").value)}`;
      }
      updateAnswerInputGate();
    }

    function updateAnswerInputGate() {
      const ready = isProfileReady() && !!selectedProblem && !!activeDraft;
      const answer = el("answer");
      if (answer) {
        answer.disabled = !ready;
        answer.placeholder = ready ? "ここに自分の考えを書きます。短くても送れます。" : "先にユーザー情報を入力し、SAVEしてください。";
        answer.classList.toggle("opacity-60", !ready);
        answer.classList.toggle("cursor-not-allowed", !ready);
      }
      ["voice-input-btn"].forEach((id) => {
        const button = el(id);
        if (!button) return;
        button.disabled = !ready;
        button.classList.toggle("opacity-60", !ready);
        button.classList.toggle("cursor-not-allowed", !ready);
      });
      updateFeedbackButtonState();
    }

    function showMessage(text, type = "info") {
      const box = el("message");
      box.className = "rounded-2xl p-4 text-sm mb-4";
      box.classList.remove("hidden");
      const styles = {
        info: "bg-cyan-400/10 border border-cyan-300/20 text-cyan-100",
        error: "bg-rose-400/10 border border-rose-300/20 text-rose-100",
        ok: "bg-lime-400/10 border border-lime-300/20 text-lime-100",
        working: "working-neon-message font-black"
      };
      box.className += " " + (styles[type] || styles.info);
      box.textContent = text;
    }

    function saveProfile(){}
function loadProfile(){
el("user-stage").value="M"; el("user-grade").value="2"; el("user-class").value="検証";
el("user-number").value=String(writingEdge.number); el("user-name").value="";
el("feedback-level").value="中学生"; profileSaved=true; savedProfileFields=profileFields();
savedProfileUserId=userId();updateProfileMode();}
function logoutProfile(){if(saveAnswerDraft()) writingEdge.logout();}
    function handleProfileEditChanged() {
      const previousId = savedProfileUserId;
      if (!saveAnswerDraft()) {
        restoreProfileFields();
        updateProfileMode();
        showMessage("下書きを保存できないため、利用者を切り替えていません。", "error");
        return false;
      }
      if (profileSaved && previousId && userId() === previousId) {
        savedProfileFields = profileFields();
        updateProfileMode();
        return true;
      }
      if (!detachAnswerDraft(true, true)) return false;
      syncedUserId = "";
      syncedIdentity = null;
      serverPendingSubmissions = [];
      writingHistory = [];
      profileSaved = false;
      writingProblems = publicProblems(writingProblems);
      renderFeedback({ initial: true, evaluation: "-", overall: "ユーザーを確認してから履歴を取得します。" });
      updateProfileMode();
      renderWritingHistory();
      updateLegacyDraftCandidates();
      return true;
    }

    function feedbackLevel() {
      const value = el("feedback-level").value;
      return FEEDBACK_LEVELS.includes(value) ? value : "中学生";
    }

    function normalizeTheme(theme) {
      return Object.prototype.hasOwnProperty.call(THEMES, theme) ? theme : "modeA";
    }

    function currentThemeMode() {
      return normalizeTheme(preferenceStorage.getItem("ethics_theme_mode"));
    }

    function themeDisplayName(theme) {
      const safeTheme = normalizeTheme(theme);
      return THEMES[safeTheme].label || (safeTheme === "modeFS" ? "FS ORANGE" : safeTheme.toUpperCase());
    }

    function themePayload() {
      const themeMode = currentThemeMode();
      return {
        themeMode,
        themeLabel: themeDisplayName(themeMode)
      };
    }

    function applyTheme(theme) {
      const choice = normalizeTheme(theme);
      // Keep the original palette readable until the light components are ready.
      const safeTheme = choice === "modeWhite" && el("theme-white").hidden ? "modeA" : choice;
      const t = THEMES[safeTheme];
      document.body.classList.toggle("white-mode", safeTheme === "modeWhite");
      document.body.classList.toggle("fs-orange-mode", safeTheme === "modeFS");
      document.documentElement.style.setProperty("--bg", t.bg);
      document.documentElement.style.setProperty("--panel", t.panel);
      document.documentElement.style.setProperty("--accent", t.accent);
      document.documentElement.style.setProperty("--accent-soft", `${t.accent}22`);
      document.documentElement.style.setProperty("--accent-line", `${t.accent}66`);
      const bgMid = t.bgMid || "#111827";
      const bgEnd = t.bgEnd || "#020617";
      document.body.style.background = safeTheme === "modeWhite" ? t.bg : `
        radial-gradient(circle at 12% 18%, ${t.accent}24, transparent 32rem),
        radial-gradient(circle at 82% 6%, rgba(255, 255, 255, 0.08), transparent 26rem),
        linear-gradient(135deg, ${t.bg} 0%, ${bgMid} 58%, ${bgEnd} 100%)
      `;
      document.body.style.color = t.text;
      preferenceStorage.setItem("ethics_theme_mode", choice);
      const themeButton = el("theme-btn");
      if (themeButton) themeButton.innerHTML = `<i class="fa-solid fa-palette" aria-hidden="true"></i> 配色 ${t.label || safeTheme.slice(4)}`;
      document.querySelectorAll("[data-theme]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.theme === safeTheme);
        btn.setAttribute("aria-pressed", String(btn.dataset.theme === safeTheme));
      });
    }

    function toggleThemeMenu(forceOpen) {
      const menu = el("theme-menu");
      const button = el("theme-btn");
      const willOpen = typeof forceOpen === "boolean" ? forceOpen : menu.classList.contains("hidden");
      menu.classList.toggle("hidden", !willOpen);
      button.setAttribute("aria-expanded", String(willOpen));
    }

    function normalizeFontSizeMode(mode) {
      return FONT_SIZE_MODES.includes(mode) ? mode : "standard";
    }

    function applyFontSizeMode(mode) {
      const normalized = normalizeFontSizeMode(mode);
      FONT_SIZE_MODES.forEach((name) => document.body.classList.remove(`font-size-${name}`));
      document.body.classList.add(`font-size-${normalized}`);
      document.querySelectorAll("[data-font-size]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.fontSize === normalized);
      });
      preferenceStorage.setItem(FONT_SIZE_STORAGE_KEY, normalized);
    }

    function speechRecognitionCtor() {
      return window.SpeechRecognition || window.webkitSpeechRecognition || null;
    }

    function isVoiceManualStopMode() {
      return !!el("voice-manual-stop") && el("voice-manual-stop").checked;
    }

    function setVoiceStatus(text, type = "info") {
      const status = el("voice-status");
      status.classList.remove("hidden", "text-slate-400", "text-cyan-200", "text-rose-200", "text-lime-200");
      status.classList.add(type === "error" ? "text-rose-200" : type === "ok" ? "text-lime-200" : type === "active" ? "text-cyan-200" : "text-slate-400");
      status.textContent = text;
    }

    function setVoiceButtonActive(active) {
      const button = el("voice-input-btn");
      isVoiceInputActive = active;
      button.classList.toggle("bg-cyan-400/25", active);
      button.innerHTML = active
        ? `<i class="fa-solid fa-microphone-lines"></i> 停止`
        : `<i class="fa-solid fa-microphone"></i> 音声入力`;
    }

    function appendRecognizedText(text) {
      if (!isProfileReady() || !selectedProblem || !activeDraft) return;
      const answer = el("answer");
      const current = answer.value.trimEnd();
      const separator = current && !/[。！？\n]$/.test(current) ? "。" : "";
      answer.value = current ? `${current}${separator}${text}` : text;
      answer.focus();
      handleAnswerInput();
    }

    function initVoiceInput() {
      const Ctor = speechRecognitionCtor();
      const button = el("voice-input-btn");
      if (!Ctor) {
        button.disabled = true;
        button.classList.add("opacity-50", "cursor-not-allowed");
        setVoiceStatus("このブラウザでは音声入力に対応していません。Safari/iOSではキーボードの音声入力を使ってください。", "error");
        return;
      }
      speechRecognition = new Ctor();
      speechRecognition.lang = "ja-JP";
      speechRecognition.interimResults = false;
      speechRecognition.continuous = isVoiceManualStopMode();
      speechRecognition.onstart = () => {
        voiceStopRequested = false;
        setVoiceButtonActive(true);
        setVoiceStatus(isVoiceManualStopMode() ? "話してください。停止を押すまで続けます。" : "話してください。認識した文字を回答欄に追加します。", "active");
      };
      speechRecognition.onresult = (event) => {
        const transcript = Array.from(event.results || [])
          .slice(event.resultIndex || 0)
          .map((result) => result[0] && result[0].transcript ? result[0].transcript.trim() : "")
          .filter(Boolean)
          .join("");
        if (transcript) {
          appendRecognizedText(transcript);
          setVoiceStatus("音声入力を回答欄に追加しました。送信前に内容を確認してください。", "ok");
        }
      };
      speechRecognition.onerror = (event) => {
        voiceStopRequested = true;
        const message = event.error === "not-allowed"
          ? "マイクの使用が許可されていません。ブラウザのマイク許可を確認してください。"
          : "音声入力に失敗しました。もう一度試すか、キーボード入力を使ってください。";
        setVoiceStatus(message, "error");
      };
      speechRecognition.onend = () => {
        if (isVoiceManualStopMode() && isVoiceInputActive && !voiceStopRequested) {
          try {
            speechRecognition.start();
            return;
          } catch (err) {
            setVoiceStatus("ブラウザ側で音声入力が終了しました。もう一度、音声入力を押してください。", "error");
          }
        }
        setVoiceButtonActive(false);
      };
    }

    function toggleVoiceInput() {
      if (!speechRecognition) {
        setVoiceStatus("このブラウザでは音声入力に対応していません。Safari/iOSではキーボードの音声入力を使ってください。", "error");
        return;
      }
      if (isVoiceInputActive) {
        voiceStopRequested = true;
        speechRecognition.stop();
        return;
      }
      try {
        voiceStopRequested = false;
        speechRecognition.continuous = isVoiceManualStopMode();
        speechRecognition.start();
      } catch (err) {
        setVoiceStatus("音声入力を開始できませんでした。少し待ってからもう一度試してください。", "error");
      }
    }

    function loadVoiceInputSettings() {
      const checkbox = el("voice-manual-stop");
      if (!checkbox) return;
      checkbox.checked = preferenceStorage.getItem(VOICE_MANUAL_STOP_STORAGE_KEY) === "true";
      checkbox.addEventListener("change", () => {
        preferenceStorage.setItem(VOICE_MANUAL_STOP_STORAGE_KEY, checkbox.checked ? "true" : "false");
        if (speechRecognition) speechRecognition.continuous = checkbox.checked;
        setVoiceStatus(checkbox.checked ? "手動停止モードにしました。停止を押すまで続けます。" : "自動終了モードにしました。短い入力向きです。", "info");
      });
    }

    async function fetchJson(params) {
      return fetchJsonDirect(params);
    }

    function statusTraceLines() {
      try { return JSON.parse(writingEdge.localStorage.getItem("writing-status-traces-v1") || "[]").map(r => r.join(" ")).join("\n") || "記録はありません。"; }
      catch (_) { return "この端末では記録を読み出せません。"; }
    }

    async function fetchJsonDirect(params, controller = new AbortController(), onLateResult = null, manualRead = false) {
      const traceId = params.action === "submissionStatus" && globalThis.crypto?.randomUUID?.();
      const traceStart = Date.now();
      function trace(stage) {
        if (!traceId) return;
        try {
          const key = "writing-status-traces-v1", rows = JSON.parse(writingEdge.localStorage.getItem(key) || "[]");
          rows.push([new Date().toISOString(), traceId, stage, (Date.now()-traceStart)+"ms"]);
          writingEdge.localStorage.setItem(key, JSON.stringify(rows.slice(-100)));
        } catch (_) { /* Diagnostics must not interrupt recovery. */ }
      }
      const payload = { ...params, ...(params.userId ? identityPayload(params.userId) : {}),
        ...(traceId ? {traceId} : {}),
        ...(["gradeWriting", "submissionStatus", "retrySubmissionSave"].includes(params.action) ? { receiptMode: "saved-item-v1" } : {}) };
      const anonymous = payload.action === "getQuestions" && !payload.userId;
      delete payload.feedbackDisplay;
      
    const reading = ["syncWriting", "getQuestions"].includes(params.action);
      const timeoutMs = params.action === "gradeWriting" ? 120000 : params.action === "submissionStatus" ? 60000 : reading ? (manualRead ? 120000 : 30000) : 25000;
      const label = params.action === "gradeWriting" ? "採点" : params.action === "submissionStatus" ? "提出結果の確認" : "データの読み込み";
      const recoverableRead = params.action === "submissionStatus" && typeof onLateResult === "function";
      const readKey = JSON.stringify([params.userId, params.problemId, params.submissionId]);
      const pendingReads = fetchJsonDirect.pendingStatusReads || (fetchJsonDirect.pendingStatusReads = new Map());
      if (recoverableRead && pendingReads.has(readKey)) {
        throw new Error("同じ提出の結果を引き続き確認しています。回答は保持しており、再送していません。");
      }
      const startedAt = Date.now();
      const feedbackRead = ["gradeWriting", "retrySubmissionSave", "submissionStatus"].includes(params.action) || (params.action === "historyExport" && !!params.feedbackDisplay);
      const meter = typeof document !== "undefined" && (feedbackRead ? document.getElementById("feedback-transfer") : reading && !params.historyOnly && document.getElementById("sync-transfer"));
      const token = {}, sizeKey = JSON.stringify([params.action, params.problemGradeScope, params.userId]);
      const sizes = fetchJsonDirect.readSizes || (fetchJsonDirect.readSizes = new Map());
      let bytes = 0, total = 0, phase = "応答待ち", tick, arm;
      const size = n => n < 1000 ? n + " B" : (n / 1000).toFixed(1) + " kB";
      function paint() {
        if (!meter || meter.transfer !== token) return;
        const hint = total ? " / " + size(total) : sizes.has(sizeKey) ? "（前回 " + size(sizes.get(sizeKey)) + "）" : "（総量未定）";
        meter.hidden = false;
        meter.textContent = phase + " " + Math.floor((Date.now()-startedAt)/1000) + "秒 · " + (feedbackRead ? "受信 " : "") + size(bytes) + hint;
        if (feedbackRead) {
          const inline = document.getElementById("feedback-transfer-inline");
          inline.hidden = false;
          inline.textContent = meter.textContent;
        }
      }
      if (meter) { meter.transfer = token; paint(); tick = window.setInterval(paint,1000); }
      let timer, hardTimer, onAbort, stage = "接続・応答待ち", outcome = "ok";
      if (recoverableRead) pendingReads.set(readKey, true);
      try {
        return await Promise.race([
          (async () => {
            try {
              trace("照会開始");
              const res = await writingEdge.request(payload,controller.signal);
              trace("応答ヘッダー受信 HTTP " + res.status);
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              stage = "応答本文の受信・JSON解析";
              let data;
              if (meter && res.body && typeof res.body.getReader === "function") {
                // Cross-origin responses may hide Content-Encoding; don't compare compressed and decoded bytes.
                if (res.type !== "cors" && !res.headers.get("Content-Encoding")) total = Number(res.headers.get("Content-Length")) || 0;
                const reader = res.body.getReader(), decoder = new TextDecoder(), parts = [];
                phase = "受信中"; paint();
                try {
                  while (true) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    if (!value.byteLength) continue;
                    bytes += value.byteLength;
                    if (manualRead && arm) arm();
                    parts.push(decoder.decode(value,{stream:true})); paint();
                  }
                } finally { reader.releaseLock(); }
                parts.push(decoder.decode()); data = JSON.parse(parts.join(""));
                total = bytes;
                if (!data.error) sizes.set(sizeKey,bytes);
              } else if (meter) {
                phase = "受信中"; paint();
                const body = await res.text();
                total = bytes = new Blob([body]).size;
                data = JSON.parse(body);
                if (!data.error) sizes.set(sizeKey,bytes);
              } else data = await res.json();
              trace("本文受信完了");
              if (traceId && data.statusTrace?.id === traceId && Array.isArray(data.statusTrace.steps)) {
                for (const [name,ms] of data.statusTrace.steps) {
                  if (/^(received|openBook|identity|history|receipt|outbox|stopped|reservations|journal|legacyReservation|failed|reply)$/.test(name) && Number.isSafeInteger(ms)) trace("GAS " + name + " +" + ms + "ms");
                }
              }
              if (data.error) {
                const error = new Error(data.error);
                error.serverResponse = true;
                error.submissionStatus = data.submissionStatus;
                throw error;
              }
              if (recoverableRead && outcome === "timeout") await onLateResult(data, null);
              return data;
            } catch (err) {
              trace(controller.signal.aborted ? "通信中止" : "照会失敗");
              if (recoverableRead && outcome === "timeout") await onLateResult(null, err);
              throw err;
            } finally {
              window.clearTimeout(hardTimer);
              if (recoverableRead) {
                pendingReads.delete(readKey);
                if (outcome === "timeout") {
                  updateRecoveryButton();
                  schedulePendingRecovery(true);
                }
              }
            }
          })(),
          new Promise((_, reject) => {
            onAbort = () => reject(new Error("読込みを中止しました。回答は保持しています。"));
            if (reading) {
              controller.signal.addEventListener("abort", onAbort, { once: true });
              if (controller.signal.aborted) return onAbort();
            }
            arm = () => { window.clearTimeout(timer); timer = window.setTimeout(() => {
              outcome = "timeout";
              trace("画面の待機時間超過");
              reject(new Error(recoverableRead
                ? "結果の確認に時間がかかっています。回答は保持しています。届いた確認結果は自動で反映します。"
                : `${label}が${timeoutMs / 1000}秒以内に完了しませんでした（${stage}）。`));
              if (recoverableRead) {
                // Keep one read alive after the UI wait ends; never resend grading or saving.
                hardTimer = window.setTimeout(() => controller.abort(), 120000 - timeoutMs);
              } else controller.abort();
            }, timeoutMs); };
            arm();
          })
        ]);
      } catch (err) {
        if (outcome !== "timeout") outcome = controller.signal.aborted ? "cancelled" : err.serverResponse ? "server" : err.name === "SyntaxError" ? "json" : /^HTTP /.test(err.message) ? "http" : "network";
        if (reading && outcome === "timeout") err.readTimedOut = true;
        if (!err.serverResponse && !err.message.startsWith(label)) err.message = `${label}に失敗しました: ${err.message}`;
        throw err;
      } finally {
        if (meter) { window.clearInterval(tick); phase = outcome === "ok" ? "受信完了" : outcome === "cancelled" ? "中止" : "受信未完了"; paint(); }
        if (feedbackRead && meter && meter.transfer === token) {
          window.setTimeout(() => {
            if (meter.transfer !== token) return;
            meter.hidden = true;
            document.getElementById("feedback-transfer-inline").hidden = true;
          }, 3000);
        }
        window.clearTimeout(timer);
        if (onAbort) controller.signal.removeEventListener("abort", onAbort);
        if (reading) {
          const entries = Array.isArray(window.writingReadDiagnostics) ? window.writingReadDiagnostics : [];
          window.writingReadDiagnostics = entries.concat({ action: params.action, elapsedMs: Date.now() - startedAt, stage, outcome }).slice(-10);
        }
      }
    }

    function showAdminMessage(text, type = "info") {
      const box = el("admin-message");
      if (!box) return;
      box.className = "rounded-2xl p-3 text-sm mb-4";
      box.classList.remove("hidden");
      const styles = {
        info: "bg-cyan-400/10 border border-cyan-300/20 text-cyan-100",
        error: "bg-rose-400/10 border border-rose-300/20 text-rose-100",
        ok: "bg-lime-400/10 border border-lime-300/20 text-lime-100"
      };
      box.className += " " + (styles[type] || styles.info);
      box.textContent = text;
    }

    function adminProblemNumber(problem, index) {
      return problemNumber(problem || {}, index || 0);
    }

    function adminProblemTitle(problem) {
      return problemTitle(problem || {});
    }

    function adminUsers() {
      return adminData && Array.isArray(adminData.users) ? adminData.users : [];
    }

    function adminProblems() {
      return adminData && Array.isArray(adminData.problems) ? adminData.problems : [];
    }

    function adminHistory() {
      return adminData && Array.isArray(adminData.history) ? adminData.history : [];
    }

    function adminUserIdLabel(user) {
      return String(user && (user.studentCode || user.userId) || "コード未確認");
    }

    function adminUserLabel(user) {
      const state = user && user.identityStatus && user.identityStatus !== "確認済" ? `（${user.identityStatus}）` : "";
      return [adminUserIdLabel(user), state, user && user.userName || ""].filter(Boolean).join(" ");
    }

    function adminFilteredUsers() {
      const grade = el("admin-grade-filter").value || "all";
      const klass = el("admin-class-filter").value || "all";
      return adminUsers().filter((user) => {
        if (grade !== "all" && normalizeGradeKey(user.grade) !== grade) return false;
        if (klass !== "all" && String(user.userClass || "") !== klass) return false;
        return true;
      });
    }

    function adminFilteredProblems() {
      const grade = el("admin-grade-filter").value || "all";
      return adminProblems().filter((problem) => grade === "all" || problemAppliesToGrade(problem.grade, grade));
    }

    function updateAdminFilters() {
      const users = adminUsers();
      const problems = adminProblems();
      const gradeSelect = el("admin-grade-filter");
      const classSelect = el("admin-class-filter");
      const userSelect = el("admin-user-filter");
      const problemSelect = el("admin-problem-filter");
      const currentGrade = gradeSelect.value || activeGradeKey() || "all";
      const currentClass = classSelect.value || "all";
      const currentUser = userSelect.value || "all";
      const currentProblem = problemSelect.value || "all";
      const grades = uniqueSorted([
        ...(users || []).map((u) => normalizeGradeKey(u.grade)),
        ...(problems || []).flatMap((p) => splitGradeKeys(p.grade)).filter((grade) => !["全学年", "中学共通", "高校共通"].includes(grade))
      ]);
      gradeSelect.innerHTML = `<option value="all">すべての学年</option>` + grades.map((grade) => `<option value="${escapeHtml(grade)}">${escapeHtml(grade)}</option>`).join("");
      gradeSelect.value = Array.from(gradeSelect.options).some((option) => option.value === currentGrade) ? currentGrade : "all";
      const filteredByGrade = users.filter((user) => gradeSelect.value === "all" || normalizeGradeKey(user.grade) === gradeSelect.value);
      const classes = uniqueSorted(filteredByGrade.map((user) => user.userClass));
      classSelect.innerHTML = `<option value="all">すべてのクラス</option>` + classes.map((klass) => `<option value="${escapeHtml(klass)}">${escapeHtml(klass)}</option>`).join("");
      classSelect.value = Array.from(classSelect.options).some((option) => option.value === currentClass) ? currentClass : "all";
      const filteredUsers = adminFilteredUsers();
      userSelect.innerHTML = `<option value="all">ユーザーIDを選択</option>` + filteredUsers.map((user) => {
        const label = adminUserLabel(user);
        return `<option value="${escapeHtml(user.userKey)}">${escapeHtml(label)}</option>`;
      }).join("");
      userSelect.value = Array.from(userSelect.options).some((option) => option.value === currentUser) ? currentUser : "all";
      const filteredProblems = adminFilteredProblems();
      problemSelect.innerHTML = `<option value="all">課題を選択</option>` + filteredProblems.map((problem, index) => {
        const label = `${adminProblemNumber(problem, index)} ${adminProblemTitle(problem)}`;
        return `<option value="${escapeHtml(problem.problemId)}">${escapeHtml(label)}</option>`;
      }).join("");
      problemSelect.value = Array.from(problemSelect.options).some((option) => option.value === currentProblem) ? currentProblem : "all";
    }

    async function loadAdminData() {
      if (!adminPassword) {
        const password = window.prompt("管理者パスワードを入力してください。");
        if (password === null) return;
        adminPassword = password;
      }
      showAdminMessage("管理者データを取得しています...", "info");
      try {
        const data = await fetchJson({ action: "adminSummary", id: SPREADSHEET_ID, password: adminPassword });
        adminData = data.admin || { users: [], problems: [], history: [] };
        updateAdminFilters();
        renderAdmin();
        showAdminMessage("管理者データを更新しました。", "ok");
      } catch (err) {
        adminPassword = "";
        showAdminMessage(err.message, "error");
      }
    }

    function openAdminPanel() {
      el("admin-panel").classList.remove("hidden");
      adminActiveTab = adminActiveTab || "class";
      renderAdminTabs();
      el("admin-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      if (!adminData) loadAdminData();
    }

    function closeAdminPanel() {
      el("admin-panel").classList.add("hidden");
      el("admin-detail-view").innerHTML = "";
    }

    function renderAdminTabs() {
      document.querySelectorAll(".admin-tab").forEach((button) => {
        const active = button.dataset.adminTab === adminActiveTab;
        button.classList.toggle("bg-cyan-300/20", active);
        button.classList.toggle("border-cyan-200", active);
      });
      document.querySelectorAll(".admin-view").forEach((view) => view.classList.add("hidden"));
      const activeView = el(`admin-${adminActiveTab}-view`);
      if (activeView) activeView.classList.remove("hidden");
    }

    function renderAdmin() {
      if (!adminData) return;
      renderAdminTabs();
      renderAdminClassView();
      renderAdminUserView();
      renderAdminProblemView();
    }

    function renderAdminClassView() {
      const container = el("admin-class-view");
      const users = adminFilteredUsers();
      const problems = adminFilteredProblems();
      if (!users.length) {
        container.innerHTML = `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">表示できるユーザーがありません。名簿シートまたは回答履歴を確認してください。</div>`;
        return;
      }
      const problemHeaders = problems.map((problem, index) => `
        <th class="admin-problem-col px-3 py-3 text-left align-top">
          <div class="font-tech text-[10px] text-cyan-200">${escapeHtml(adminProblemNumber(problem, index))}</div>
          <div class="mt-1 whitespace-normal break-words text-[11px] leading-snug text-slate-100">${escapeHtml(adminProblemTitle(problem))}</div>
        </th>
      `).join("");
      const rows = users.map((user) => {
        const counts = user.counts || {};
        const themeLine = user.theme ? `<div class="mt-1 text-[9px] font-black uppercase text-orange-200/80">Theme: ${escapeHtml(user.theme)}</div>` : "";
        const fixed = `
          <td class="admin-sticky admin-col-number break-all px-2 py-2 text-center text-[10px] font-black" title="${escapeHtml(adminUserIdLabel(user))}">${escapeHtml(adminUserIdLabel(user))}</td>
          <td class="admin-sticky admin-col-name px-3 py-2 text-xs font-bold"><div class="whitespace-normal break-words leading-snug">${escapeHtml(user.userName || "--")}</div>${user.identityStatus && user.identityStatus !== "確認済" ? `<div class="mt-1 text-[10px] text-amber-200">${escapeHtml(user.identityStatus)}</div>` : ""}${themeLine}</td>
          <td class="admin-sticky admin-col-a px-2 py-2 text-center text-xs font-black">${Number(counts.A || 0)}</td>
          <td class="admin-sticky admin-col-ap px-2 py-2 text-center text-xs font-black">${Number(counts["A'"] || 0)}</td>
          <td class="admin-sticky admin-col-b px-2 py-2 text-center text-xs font-black">${Number(counts.B || 0)}</td>
          <td class="admin-sticky admin-col-c px-2 py-2 text-center text-xs font-black">${Number(counts.C || 0)}</td>
          <td class="admin-sticky admin-col-f px-2 py-2 text-center text-xs font-black">${Number(counts.F || 0)}</td>
          <td class="admin-sticky admin-col-impression px-2 py-2 text-center text-xs font-black">${Number(counts.impression || 0)}</td>
          <td class="admin-sticky admin-col-total px-2 py-2 text-center text-xs font-black">${Number(counts.total || 0)}</td>
        `;
        const cells = problems.map((problem) => {
          const cell = (user.cells || {})[problem.problemId] || { status: "未提出", attempts: 0 };
          const statusClass = cell.status === "未提出" ? "admin-status-missing" : cell.status === "記録" ? "admin-status-record" : "admin-status-eval";
          const sub = cell.status === "未提出" ? "未提出" : `${cell.attempts || 0}回${cell.date ? ` / ${cell.date.slice(0, 10)}` : ""}`;
          return `
            <td class="admin-problem-col px-2 py-2 align-top">
              <button type="button" class="admin-cell-button" data-admin-user="${escapeHtml(user.userKey)}" data-admin-problem="${escapeHtml(problem.problemId)}">
                <span class="block text-xs font-black ${statusClass}">${escapeHtml(cell.status || "未提出")}</span>
                <span class="mt-1 block text-[10px] text-slate-400">${escapeHtml(sub)}</span>
              </button>
            </td>
          `;
        }).join("");
        return `<tr>${fixed}${cells}</tr>`;
      }).join("");
      container.innerHTML = `
        <div class="mb-2 text-xs text-slate-400">左側のユーザーID・名前・評価数は固定、課題部分は横にスクロールできます。</div>
        <div class="admin-table-wrap">
          <table class="admin-table text-sm">
            <thead>
              <tr>
                <th class="admin-sticky admin-col-number px-2 py-3 text-center text-[10px] uppercase">ユーザーID</th>
                <th class="admin-sticky admin-col-name px-3 py-3 text-left text-[10px] uppercase">名前</th>
                <th class="admin-sticky admin-col-a px-2 py-3 text-center text-[10px] uppercase">A</th>
                <th class="admin-sticky admin-col-ap px-2 py-3 text-center text-[10px] uppercase">A'</th>
                <th class="admin-sticky admin-col-b px-2 py-3 text-center text-[10px] uppercase">B</th>
                <th class="admin-sticky admin-col-c px-2 py-3 text-center text-[10px] uppercase">C</th>
                <th class="admin-sticky admin-col-f px-2 py-3 text-center text-[10px] uppercase">F</th>
                <th class="admin-sticky admin-col-impression px-2 py-3 text-center text-[10px] uppercase">感想</th>
                <th class="admin-sticky admin-col-total px-2 py-3 text-center text-[10px] uppercase">計</th>
                ${problemHeaders}
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;
      container.querySelectorAll("[data-admin-user][data-admin-problem]").forEach((button) => {
        button.addEventListener("click", () => renderAdminDetail(button.dataset.adminUser, button.dataset.adminProblem));
      });
    }

    function renderAdminUserView() {
      const container = el("admin-user-view");
      const selected = el("admin-user-filter").value;
      if (!selected || selected === "all") {
        container.innerHTML = `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">ユーザーIDを選択してください。</div>`;
        return;
      }
      const user = adminUsers().find((item) => item.userKey === selected);
      const rows = adminHistory().filter((item) => item.userKey === selected);
      const themeLine = user && user.theme ? `<div class="mt-1 text-xs font-black uppercase text-orange-200/80">Theme: ${escapeHtml(user.theme)}</div>` : "";
      container.innerHTML = `
        <div class="rounded-2xl border border-white/10 bg-slate-950/35 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="break-words text-sm font-black text-slate-100">${escapeHtml(user ? adminUserLabel(user) : selected)}</div>
              ${themeLine}
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" class="rounded-2xl border border-cyan-300/30 bg-cyan-400/10 hover:bg-cyan-400/15 px-4 py-2 text-xs font-black text-cyan-100" data-admin-browse-user="${escapeHtml(selected)}">
                ブラウザで開く
              </button>
              <button type="button" class="rounded-2xl border border-orange-300/30 bg-orange-400/10 hover:bg-orange-400/15 px-4 py-2 text-xs font-black text-orange-100" data-admin-print-user="${escapeHtml(selected)}">
                PDF保存
              </button>
            </div>
          </div>
          <div class="mt-3 space-y-2">${rows.length ? rows.map(adminHistoryCard).join("") : `<div class="text-sm text-slate-400">提出履歴はありません。</div>`}</div>
        </div>
      `;
      container.querySelector("[data-admin-browse-user]")?.addEventListener("click", () => exportAdminUserHistory(selected, "browse"));
      container.querySelector("[data-admin-print-user]")?.addEventListener("click", () => exportAdminUserHistory(selected, "print"));
    }

    function renderAdminProblemView() {
      const container = el("admin-problem-view");
      const selected = el("admin-problem-filter").value;
      if (!selected || selected === "all") {
        container.innerHTML = `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">課題を選ぶと提出者一覧を表示します。</div>`;
        return;
      }
      const problem = adminProblems().find((item) => item.problemId === selected);
      const users = adminFilteredUsers();
      const rows = users.map((user) => {
        const history = adminHistory().filter((item) => item.userKey === user.userKey && item.problemId === selected);
        const latest = history[0] || null;
        const status = latest ? (normalizeAssignmentType(problem && problem.assignmentType) === "感想" ? "記録" : evaluationDisplay(latest.evaluation)) : "未提出";
        return `
          <button type="button" class="w-full rounded-2xl border border-white/10 bg-slate-950/35 p-3 text-left hover:border-cyan-300/50" data-admin-user="${escapeHtml(user.userKey)}" data-admin-problem="${escapeHtml(selected)}">
            <div class="flex flex-wrap justify-between gap-2">
              <span class="break-words font-black text-slate-100">${escapeHtml(adminUserLabel(user))}</span>
              <span class="text-xs font-black ${latest ? "text-cyan-100" : "text-slate-500"}">${escapeHtml(status)}</span>
            </div>
            <div class="mt-1 text-xs text-slate-400">${latest ? `${history.length}回 / ${latest.date}` : "未提出"}</div>
          </button>
        `;
      }).join("");
      container.innerHTML = `
        <div class="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">
          <div class="font-tech text-[10px] text-cyan-200">${escapeHtml(problem ? adminProblemNumber(problem, 0) : selected)}</div>
          <div class="mt-1 font-black text-slate-100">${escapeHtml(problem ? adminProblemTitle(problem) : selected)}</div>
        </div>
        <div class="grid md:grid-cols-2 xl:grid-cols-3 gap-2">${rows}</div>
      `;
      container.querySelectorAll("[data-admin-user][data-admin-problem]").forEach((button) => {
        button.addEventListener("click", () => renderAdminDetail(button.dataset.adminUser, button.dataset.adminProblem));
      });
    }

    function adminHistoryCard(item) {
      const problem = adminProblems().find((p) => p.problemId === item.problemId) || {};
      const impression = isImpressionTask(item.assignmentType || problem.assignmentType);
      return `
        <details class="rounded-2xl border border-white/10 bg-slate-950/40 p-3">
          <summary class="cursor-pointer list-none">
            <div class="flex flex-wrap justify-between gap-2">
              <span class="font-black text-slate-100">${escapeHtml(adminProblemNumber(problem, 0))} ${escapeHtml(adminProblemTitle(problem))}</span>
              <span class="text-xs font-black text-cyan-100">${escapeHtml(impression ? "記録" : evaluationDisplay(item.evaluation))}</span>
            </div>
            <div class="mt-1 text-xs text-slate-400">${escapeHtml(item.date || "")}</div>
          </summary>
          <div class="mt-3 grid gap-2">${adminDetailMarkup([item])}</div>
        </details>
      `;
    }

    function adminDetailMarkup(items) {
      if (!items.length) return `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">提出はありません。</div>`;
      return items.map((item) => {
        const problem = adminProblems().find((p) => p.problemId === item.problemId) || {};
        const impression = isImpressionTask(item.assignmentType || problem.assignmentType);
        return `
          <div class="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
            <div class="flex flex-wrap justify-between gap-2">
              <div class="text-xs text-slate-400">${escapeHtml(item.date || "")}</div>
              <div class="text-xs font-black text-cyan-100">${escapeHtml(impression ? "記録" : evaluationDisplay(item.evaluation))}</div>
            </div>
            <div class="mt-3 grid gap-3">
              <div class="rounded-2xl bg-white/5 border border-white/10 p-3"><div class="mb-1 text-[10px] font-black tracking-[0.16em] text-slate-400 uppercase">Answer</div><p class="tex-content leading-relaxed text-slate-100">${textToHtml(item.answer || "--")}</p></div>
              <div class="rounded-2xl bg-cyan-400/10 border border-cyan-300/20 p-3"><div class="mb-1 text-[10px] font-black text-cyan-200">全体コメント</div><p class="tex-content leading-relaxed text-slate-100">${textToHtml(item.overall || "--")}</p></div>
              <div class="grid md:grid-cols-2 gap-3">
                <div class="rounded-2xl bg-emerald-400/10 border border-emerald-300/20 p-3"><div class="mb-1 text-[10px] font-black text-emerald-200">良い点</div><p class="tex-content leading-relaxed text-slate-100">${textToHtml(item.good || "--")}</p></div>
                <div class="rounded-2xl bg-amber-400/10 border border-amber-300/20 p-3"><div class="mb-1 text-[10px] font-black text-amber-200">直すと良い点</div><p class="tex-content leading-relaxed text-slate-100">${textToHtml(item.improve || "--")}</p></div>
              </div>
              ${!impression && criteriaMarkup(item.criteria) ? `<div class="rounded-2xl bg-white/5 border border-white/10 p-3"><div class="mb-3 text-[10px] font-black tracking-[0.16em] text-slate-300 uppercase">理解の整理</div><div class="space-y-2">${criteriaMarkup(item.criteria)}</div></div>` : ""}
              ${!impression ? `<div class="rounded-2xl bg-violet-400/10 border border-violet-300/20 p-3"><div class="mb-1 text-[10px] font-black text-violet-200">模範解答</div><p class="tex-content leading-relaxed text-slate-100 no-copy">${textToHtml(item.modelAnswer || "--")}</p></div>` : ""}
            </div>
          </div>
        `;
      }).join("");
    }

    function renderAdminDetail(userKey, problemId) {
      const user = adminUsers().find((item) => item.userKey === userKey);
      const problem = adminProblems().find((item) => item.problemId === problemId);
      const items = adminHistory().filter((item) => item.userKey === userKey && item.problemId === problemId);
      el("admin-detail-view").innerHTML = `
        <div class="rounded-[1.4rem] border border-white/10 bg-white/5 p-4">
          <div class="flex flex-wrap justify-between gap-2 mb-3">
            <div>
              <div class="text-xs text-slate-400">詳細</div>
              <div class="break-words font-black text-slate-100">${escapeHtml(user ? adminUserLabel(user) : userKey)}</div>
            </div>
            <div class="text-right">
              <div class="font-tech text-[10px] text-cyan-200">${escapeHtml(problem ? adminProblemNumber(problem, 0) : problemId)}</div>
              <div class="font-black text-slate-100">${escapeHtml(problem ? adminProblemTitle(problem) : problemId)}</div>
            </div>
          </div>
          <div class="grid gap-3">${adminDetailMarkup(items)}</div>
        </div>
      `;
      renderTexIn(el("admin-detail-view"));
      el("admin-detail-view").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    function problemNumberForExport(problem, index = 0) {
      return problem && (problem.problemNumber || problem.number) ? String(problem.problemNumber || problem.number) : ("0000" + (index + 1)).slice(-4);
    }

    function problemTitleForExport(problem, fallback = "問題") {
      return (problem && (problem.title || problem.subunit || problem.unit || problem.prompt || problem.problemId)) || fallback;
    }

    function problemSortKeyForExport(problem, index) {
      const order = Number(problem && problem.order);
      const number = Number(String(problemNumberForExport(problem, index)).replace(/[^\d]/g, ""));
      return [
        String(Number.isFinite(order) ? order : 999999).padStart(6, "0"),
        String(Number.isFinite(number) ? number : 999999).padStart(6, "0"),
        problemTitleForExport(problem, "")
      ].join("|");
    }

    function groupHistoryForPrint(items, problems) {
      const problemMap = {};
      (problems || []).forEach((problem, index) => {
        problemMap[problem.problemId] = { ...problem, exportIndex: index };
      });
      const groups = {};
      (items || []).forEach((rawItem) => {
        if (!rawItem || !rawItem.problemId) return;
        const problem = problemMap[rawItem.problemId] || { problemId: rawItem.problemId, prompt: rawItem.prompt, exportIndex: 999999 };
        const key = rawItem.problemId;
        if (!groups[key]) {
          groups[key] = {
            problem,
            sortKey: problemSortKeyForExport(problem, problem.exportIndex || 0),
            attempts: []
          };
        }
        groups[key].attempts.push(completeFeedbackForDisplay(rawItem));
      });
      return Object.values(groups).map((group) => {
        group.attempts.sort((a, b) => historyTimeValue(a) - historyTimeValue(b));
        return group;
      }).sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey), "ja"));
    }

    function printCriteriaMarkup(criteria) {
      const list = Array.isArray(criteria) ? criteria.filter((item) => item && item.label && item.status && item.comment).slice(0, 8) : [];
      if (!list.length) return "";
      return `
        <div class="print-block">
          <div class="print-label">理解の整理</div>
          <div class="print-criteria">
            ${list.map((item) => `
              <div class="print-criterion">
                <strong>${escapeHtml(item.status)}</strong>
                <strong>${escapeHtml(item.label)}</strong>
                <span class="tex-content">${textToHtml(item.comment)}</span>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    function ordinalLabel(number) {
      const n = Number(number) || 0;
      const mod100 = n % 100;
      if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
      const mod10 = n % 10;
      if (mod10 === 1) return `${n}st`;
      if (mod10 === 2) return `${n}nd`;
      if (mod10 === 3) return `${n}rd`;
      return `${n}th`;
    }

    function renderPrintAttempt(item, index, problem) {
      const assignmentType = normalizeAssignmentType(item.assignmentType || (problem && problem.assignmentType));
      const impression = isImpressionTask(assignmentType);
      const evaluation = impression ? "記録" : evaluationDisplay(item.evaluation);
      const challengeLabel = `${ordinalLabel(index + 1)} Challenge`;
      return `
        <section class="print-attempt">
          <div class="print-attempt-head">
            <span>${escapeHtml(challengeLabel)}</span>
            <span>${escapeHtml(item.date || "")}</span>
            <span class="print-evaluation">${escapeHtml(evaluation || "--")}</span>
          </div>
          <div class="print-block">
            <div class="print-label">回答</div>
            <p class="print-text tex-content">${textToHtml(item.answer || "--")}</p>
          </div>
          <div class="print-block">
            <div class="print-label">Feedback</div>
            <p class="print-text tex-content">${textToHtml(item.overall || "--")}</p>
          </div>
          <div class="print-grid">
            <div class="print-block">
              <div class="print-label">良い点</div>
              <p class="print-text tex-content">${textToHtml(item.good || "--")}</p>
            </div>
            <div class="print-block">
              <div class="print-label">直すと良い点</div>
              <p class="print-text tex-content">${textToHtml(item.improve || "--")}</p>
            </div>
          </div>
          <div class="print-block">
            <div class="print-label">書くときのポイント</div>
            <p class="print-text tex-content">${textToHtml(item.next || "--")}</p>
          </div>
          ${impression ? "" : printCriteriaMarkup(item.criteria)}
          ${!impression && item.revisedAnswer ? `
          <div class="print-block">
            <div class="print-label">添削後の解答例</div>
            <p class="print-text tex-content">${textToHtml(item.revisedAnswer)}</p>
          </div>
          ` : ""}
        </section>
      `;
    }

    function buildLatestReturnHtml({ title, subtitle, items, problems }) {
      const problemMap = new Map((problems || []).map((problem, index) => [problem.problemId, { ...problem, exportIndex: index }]));
      const latest = new Map();
      for (const item of items || []) {
        if (!item || typeof item.problemId !== "string" || !item.problemId ||
            !Number.isFinite(item.submittedAtMs) || !Number.isInteger(item.printSequence)) throw new Error("最新の履歴を照合できません。");
        const previous = latest.get(item.problemId);
        if (!previous || item.submittedAtMs > previous.submittedAtMs ||
            (item.submittedAtMs === previous.submittedAtMs && item.printSequence > previous.printSequence)) latest.set(item.problemId, item);
      }
      if (!latest.size) { window.alert("印刷できる履歴がありません。"); return ""; }
      const rows = [...latest.values()].map(item => ({ item, problem: problemMap.get(item.problemId) || { problemId: item.problemId, exportIndex: 999999 } }));
      rows.sort((a, b) => problemSortKeyForExport(a.problem, a.problem.exportIndex).localeCompare(problemSortKeyForExport(b.problem, b.problem.exportIndex), "ja"));
      return `<article class="print-page"><header class="print-header"><h1 class="print-title">${escapeHtml(title)}</h1><div class="print-subtitle">${escapeHtml(subtitle)}</div></header>${rows.map(({ item, problem }) => {
        const evaluation = isImpressionTask(normalizeAssignmentType(item.assignmentType || problem.assignmentType)) ? "記録" : evaluationDisplay(item.evaluation);
        return `<section class="print-return-item"><h2 class="print-return-heading">${escapeHtml(problemNumberForExport(problem, problem.exportIndex))} ${escapeHtml(problemTitleForExport(problem, item.problemId))} <span class="print-return-date">${escapeHtml(item.date || "")}</span> <span>評価：${escapeHtml(evaluation || "--")}</span></h2><p class="print-return-text"><strong>回答：</strong><span>${escapeHtml(item.answer || "--")}</span> <strong>評価コメント：</strong><span>${escapeHtml(item.overall || "--")}</span></p></section>`;
      }).join("")}</article>`;
    }

    function buildPrintExportHtml({ title, subtitle, items, problems, printSelection = "all" }) {
      if (printSelection === "latest") return buildLatestReturnHtml({ title, subtitle, items, problems });
      const groups = groupHistoryForPrint(items, problems);
      if (!groups.length) {
        window.alert("PDF化できる履歴がありません。");
        return "";
      }
      return `
        <article class="print-page">
          <header class="print-header">
            <h1 class="print-title">${escapeHtml(title)}</h1>
            <div class="print-subtitle">${escapeHtml(subtitle)}</div>
          </header>
          ${groups.map((group) => {
            const problem = group.problem || {};
            const number = problemNumberForExport(problem, problem.exportIndex || 0);
            const prompt = problem.prompt || (group.attempts[0] && group.attempts[0].prompt) || problemTitleForExport(problem);
            const meta = [problem.grade || (group.attempts[0] && group.attempts[0].grade), problem.subject, problem.unit || (group.attempts[0] && group.attempts[0].unit), problem.subunit || (group.attempts[0] && group.attempts[0].subunit)].filter(Boolean).join(" / ");
            return `
              <section class="print-problem">
                <h2 class="print-problem-title">${escapeHtml(number)} ${escapeHtml(problemTitleForExport(problem, problem.problemId || "問題"))}</h2>
                <div class="print-problem-meta">${escapeHtml(meta)}</div>
                <div class="print-block">
                  <div class="print-label">問題</div>
                  <p class="print-text tex-content">${textToHtml(prompt || "--")}</p>
                </div>
                ${group.attempts.map((item, index) => renderPrintAttempt(item, index, problem)).join("")}
              </section>
            `;
          }).join("")}
        </article>
      `;
    }

    function renderPrintExport(payload) {
      const html = buildPrintExportHtml(payload);
      if (!html) return false;
      el("print-export-content").innerHTML = html;
      renderTexIn(el("print-export-content"));
      return true;
    }

    function printWindowHtml({ title, bodyHtml }) {
      return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>

  <style>
    body { margin: 0; background: #f3f4f6; color: #111827; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .print-toolbar { position: sticky; top: 0; z-index: 10; display: flex; justify-content: flex-end; gap: 0.5rem; padding: 0.75rem 1rem; background: rgba(255, 255, 255, 0.94); border-bottom: 1px solid #d1d5db; }
    .print-toolbar button { border: 1px solid #111827; border-radius: 0.4rem; background: #111827; color: #fff; font-weight: 800; padding: 0.45rem 0.8rem; cursor: pointer; }
    .print-page { max-width: 160mm; margin: 1rem auto; background: #fff; color: #111827; padding: 0.9rem; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12); box-sizing: border-box; overflow-wrap: anywhere; }
    .print-header { border-bottom: 2px solid #111827; padding-bottom: 0.6rem; margin-bottom: 0.8rem; }
    .print-title { font-size: 1.25rem; font-weight: 900; margin: 0; }
    .print-subtitle { margin-top: 0.22rem; color: #4b5563; font-size: 0.78rem; }
    .print-problem { break-inside: avoid; page-break-inside: avoid; margin: 0 0 0.8rem; border: 1px solid #d1d5db; border-radius: 0.35rem; padding: 0.7rem; box-sizing: border-box; max-width: 100%; }
    .print-problem-title { font-size: 0.94rem; font-weight: 900; margin: 0 0 0.3rem; }
    .print-problem-meta { font-size: 0.72rem; color: #4b5563; margin-bottom: 0.45rem; }
    .print-attempt { break-inside: avoid; page-break-inside: avoid; border-top: 1px solid #e5e7eb; padding-top: 0.55rem; margin-top: 0.55rem; }
    .print-attempt-head { display: flex; justify-content: flex-start; align-items: baseline; gap: 0.55rem; flex-wrap: wrap; font-weight: 800; font-size: 0.78rem; margin-bottom: 0.4rem; }
    .print-evaluation { display: inline-flex; align-items: center; gap: 0.2rem; border: 1px solid #d1d5db; border-radius: 999px; padding: 0.08rem 0.45rem; font-weight: 900; }
    .print-block { margin: 0.42rem 0; border: 1px solid #e5e7eb; border-radius: 0.35rem; padding: 0.5rem; background: #fff; box-sizing: border-box; }
    .print-label { font-size: 0.72rem; font-weight: 900; color: #374151; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 0.15rem; }
	    .print-text { white-space: pre-wrap; line-height: 1.55; font-size: 0.84rem; margin: 0; overflow-wrap: anywhere; }
	    .tex-content .katex { font-size: 1.02em; }
	    .tex-content .katex-display { margin: 0.35rem 0; overflow-x: auto; overflow-y: hidden; }
    .print-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.45rem; }
    .print-return-item { border-top: 1px solid #9ca3af; margin-top: 1.5mm; padding-top: 1mm; break-inside: auto; page-break-inside: auto; }
    .print-return-heading { font-size: 9pt; line-height: 1.45; margin: 0 0 0.5mm; break-after: avoid; page-break-after: avoid; }
    .print-return-date { font-weight: 400; white-space: nowrap; }
    .print-return-text { font-size: 8.8pt; line-height: 1.45; margin: 0; white-space: normal; overflow-wrap: anywhere; }
    .print-criteria { display: grid; gap: 0.35rem; margin-top: 0.25rem; }
    .print-criterion { display: grid; grid-template-columns: 1.6rem minmax(4.5rem, 7rem) 1fr; gap: 0.3rem; align-items: start; font-size: 0.78rem; border: 1px solid #e5e7eb; border-radius: 0.35rem; padding: 0.32rem; box-sizing: border-box; }
    @page { size: B5 portrait; margin: 15mm; }
    @media print {
      body { background: #fff; }
      .print-toolbar { display: none; }
      .print-page { width: 100%; max-width: 100%; margin: 0; padding: 0; box-shadow: none; font-size: 9.5pt; }
      .print-header { border-bottom-width: 1px; padding-bottom: 1.5mm; margin-bottom: 2mm; }
      .print-title { font-size: 12pt; line-height: 1.25; }
      .print-subtitle { font-size: 8pt; margin-top: 0.8mm; }
      .print-problem { border: 0; border-top: 1px solid #9ca3af; border-radius: 0; padding: 1.5mm 0 0; margin: 2mm 0 0; }
      .print-problem-title { font-size: 10pt; line-height: 1.25; margin-bottom: 0.6mm; }
      .print-problem-meta { font-size: 8pt; margin-bottom: 0.8mm; }
      .print-attempt { padding-top: 1mm; margin-top: 1mm; }
      .print-attempt-head { font-size: 8pt; gap: 2mm; margin-bottom: 0.5mm; }
      .print-evaluation { border: 0; border-radius: 0; padding: 0; font-size: 9pt; }
      .print-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 3mm; }
      .print-problem, .print-attempt { break-inside: auto; page-break-inside: auto; }
      .print-header, .print-problem-title, .print-problem-meta, .print-attempt-head { break-after: avoid; page-break-after: avoid; }
      .print-block { border: 0; border-radius: 0; margin: 1mm 0; padding: 0; break-inside: avoid; page-break-inside: avoid; }
      .print-label { font-size: 8pt; line-height: 1.25; letter-spacing: 0; margin-bottom: 0.3mm; }
      .print-text { font-size: 8.8pt; line-height: 1.45; }
      .print-criteria { gap: 0.6mm; margin-top: 0.6mm; }
      .print-criterion { border: 0; border-bottom: 1px dotted #d1d5db; border-radius: 0; padding: 0.5mm 0; font-size: 8pt; break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="print-toolbar">
    <button type="button" onclick="window.print()">PDF保存</button>
    <button type="button" onclick="window.close()">閉じる</button>
  </div>
  ${bodyHtml}
</body>
</html>`;
    }

    function openHistoryInNewTab(payload, openedWindow) {
      const bodyHtml = buildPrintExportHtml(payload);
      if (!bodyHtml) {
        if (openedWindow && !openedWindow.closed) openedWindow.close();
        return false;
      }
      if (!openedWindow) {
        window.alert("新しいタブを開けませんでした。ポップアップブロックを確認してください。");
        return false;
      }
      openedWindow.document.open();
      openedWindow.document.write(printWindowHtml({ title: payload.title, bodyHtml }));
      openedWindow.document.close();
      window.setTimeout(() => renderTexIn(openedWindow.document), 0);
      return true;
    }

    async function exportStudentHistory(mode = "print") {
      if (!isProfileReady()) {
        showMessage("ユーザー情報を保存すると、PDF用一覧を作成できます。", "error");
        return;
      }
      const exportedUserId = userId();
      const printSelection = el("history-print-selection").value === "all" ? "all" : "latest";
      const exportContextMatches = () => isProfileReady() && userId() === exportedUserId;
      const openedWindow = mode === "browse" ? window.open("", "_blank") : null;
      const closeStaleExport = () => {
        if (openedWindow && !openedWindow.closed) openedWindow.close();
      };
      if (mode === "browse" && !openedWindow) {
        showMessage("新しいタブを開けませんでした。ポップアップブロックを確認してください。", "error");
        return;
      }
      const userLabel = `${userSchoolCode()} ${el("user-class").value.trim()}-${el("user-number").value.trim()} ${normalizeUserName(el("user-name").value)}`;
      let items = [];
      let usedFallback = false;
      try {
        showMessage("PDF用履歴を取得しています...", "info");
        const data = await fetchJson({
          action: "historyExport",
          printLatest: printSelection === "latest",
          id: SPREADSHEET_ID,
          userId: exportedUserId,
          userName: normalizeUserName(el("user-name").value),
          userClass: el("user-class").value.trim(),
          userNumber: el("user-number").value.trim(),
          schoolCode: userSchoolCode(),
          ...themePayload()
        });
        if (!exportContextMatches()) return closeStaleExport();
        if (printSelection === "latest" && (data.success !== true || data.userId !== exportedUserId || data.historySelection !== "latest" || data.historyComplete !== true ||
            !Array.isArray(data.history) || data.history.some(item => !item || typeof item.problemId !== "string" || !item.problemId ||
              typeof item.answer !== "string" || typeof item.evaluation !== "string" || typeof item.overall !== "string" ||
              !Number.isFinite(item.submittedAtMs) || item.submittedAtMs < 0 || !Number.isInteger(item.printSequence) || item.printSequence < 2) ||
            new Set(data.history.map(item => item.problemId)).size !== data.history.length)) {
          throw new Error("最新回答の確認が完了していません。");
        }
        items = Array.isArray(data.history) ? data.history : [];
      } catch (err) {
        if (!exportContextMatches()) return closeStaleExport();
        if (printSelection === "latest") {
          closeStaleExport();
          showMessage("最新の回答を確認できないため、返却用の印刷は保留しました。履歴・回答は保持しています。" + err.message, "error");
          return;
        }
        items = syncedUserId === exportedUserId && Array.isArray(writingHistory) ? writingHistory : [];
        usedFallback = true;
        if (!items.length) {
          showMessage("PDF用履歴を取得できませんでした: " + err.message, "error");
          if (openedWindow && !openedWindow.closed) openedWindow.close();
          return;
        }
      }
      if (printSelection === "all" && !items.length && Array.isArray(writingHistory) && writingHistory.length) {
        items = writingHistory;
        usedFallback = true;
      }
      if (printSelection === "latest" && !items.length) {
        closeStaleExport();
        showMessage("印刷できる履歴がありません。", "info");
        return;
      }
      const payload = {
        title: printSelection === "latest" ? "回答・評価返却表" : "Writing Feedback History",
        subtitle: `${userLabel} / ${new Date().toLocaleString("ja-JP")}`,
        items,
        problems: writingProblems,
        printSelection
      };
      if (mode === "browse") {
        if (openHistoryInNewTab(payload, openedWindow)) {
          showMessage(usedFallback ? "同期済み履歴で新しいタブを開きました。" : "新しいタブでPDF用一覧を開きました。", "ok");
        }
        return;
      }
      if (renderPrintExport(payload)) {
        window.setTimeout(() => { if (exportContextMatches()) window.print(); }, 100);
        showMessage(usedFallback ? "同期済み履歴でPDF用一覧を開きました。印刷画面からPDF保存できます。" : "PDF用一覧を開きました。印刷画面からPDF保存できます。", "ok");
      }
    }

    function exportAdminUserHistory(userKey, mode = "print") {
      const user = adminUsers().find((item) => item.userKey === userKey);
      const items = adminHistory().filter((item) => item.userKey === userKey);
      const label = user ? adminUserLabel(user) : userKey;
      const payload = {
        title: "Writing Feedback History",
        subtitle: `${label} / 管理者出力 / ${new Date().toLocaleString("ja-JP")}`,
        items,
        problems: adminProblems()
      };
      if (mode === "browse") {
        openHistoryInNewTab(payload, window.open("", "_blank"));
        return;
      }
      if (renderPrintExport(payload)) {
        window.print();
      }
    }

    function renderLimits() {
      const state = writingConfig.writingAiEnabled ? "ON" : "OFF";
      const unlimited = selectedProblem && (selectedProblem.attemptsUnlimited || Number(selectedProblem.maxAttempts || 0) === 0);
      const maxAttempts = selectedProblem ? (selectedProblem.maxAttempts || writingConfig.writingMaxAttemptsPerProblem || usage.maxAttemptsPerProblem || 3) : (writingConfig.writingMaxAttemptsPerProblem || usage.maxAttemptsPerProblem || 3);
      const type = selectedProblem ? normalizeAssignmentType(selectedProblem.assignmentType) : "記述";
      const limitLabel = type === "感想" ? "この感想" : "同じ問題";
      const remaining = selectedProblem ? Math.max(0, Number(selectedProblem.attemptsRemaining || 0)) : "--";
      const used = selectedProblem ? Math.max(0, Number(selectedProblem.attemptCount || 0)) : "--";
      const limitLine = selectedProblem && selectedProblem.personalStateUnknown ? "提出回数: 未取得" : unlimited ? `${limitLabel}: <b>${used}回</b>` : `${limitLabel}: <b>${used} / ${maxAttempts}回</b><br>残り: <b>${remaining}回</b>`;
      el("limit-status").innerHTML = `AIフィードバック: <b>${state}</b><br>${limitLine}<br>model: <b>${writingConfig.writingModel || "gpt-5.6-luna"}</b>`;
      renderAnnouncement();
    }

    function renderAnnouncement() {
      const box = el("announcement-box");
      const text = String(writingConfig.announcementText || "").trim();
      const enabled = !!writingConfig.announcementEnabled && !!text;
      box.classList.toggle("hidden", !enabled);
      setTexText("announcement-text", enabled ? text : "");
    }

    function normalizeGradeKey(value) {
      const s = String(value || "").trim().toUpperCase();
      if (!s) return "";
      if (["全学年", "ALL", "COMMON", "共通"].includes(s)) return "全学年";
      if (["中学共通", "中学生共通", "M共通", "MIDDLE"].includes(s)) return "中学共通";
      if (["高校共通", "高校生共通", "H共通", "HIGH"].includes(s)) return "高校共通";
      const direct = s.match(/^([MH])\s*([1-3])$/);
      if (direct) return `${direct[1]}${direct[2]}`;
      const middle = s.match(/中\s*([1-3])/);
      if (middle) return `M${middle[1]}`;
      const high = s.match(/高\s*([1-3])/);
      if (high) return `H${high[1]}`;
      return s;
    }

    function splitGradeKeys(value) {
      const raw = String(value || "").trim();
      if (!raw) return [];
      return raw.split(/\s*(?:\/|／|,|、|，)\s*/).map(normalizeGradeKey).filter(Boolean);
    }

    function gradeStage(grade) {
      const normalized = normalizeGradeKey(grade);
      if (/^M[1-3]$/.test(normalized)) return "M";
      if (/^H[1-3]$/.test(normalized)) return "H";
      return "";
    }

    function problemAppliesToGrade(problemGrade, selectedGrade) {
      const problemGrades = splitGradeKeys(problemGrade);
      const selected = normalizeGradeKey(selectedGrade);
      if (!selected) return false;
      if (!problemGrades.length) return false;
      const stage = gradeStage(selected);
      return problemGrades.some((problem) => {
        if (problem === selected || problem === "全学年") return true;
        if (stage === "M" && problem === "中学共通") return true;
        if (stage === "H" && problem === "高校共通") return true;
        return false;
      });
    }

    function activeGradeKey() {
      return ensureUserGradeControls();
    }

    function problemSubject(problem) {
      if (problem.subject || problem.subjectName || problem.course) return problem.subject || problem.subjectName || problem.course;
      const text = [problem.unit, problem.subunit, problem.prompt].filter(Boolean).join(" ");
      if (/化学|物理|生物|地学|酸化|還元|電流|磁界|力|運動|天気|大地|植物|動物/.test(text)) return "理科";
      if (/文法|読解|古文|漢文|説明文|物語|作文|要旨|主題/.test(text)) return "国語";
      if (/関数|方程式|図形|確率|整数|計算|証明|比例|反比例/.test(text)) return "数学";
      if (/歴史|地理|公民|政治|経済|資料|時代|地域/.test(text)) return "社会";
      if (/英語|英文|語順|時制|文法|単語|リスニング/.test(text)) return "英語";
      return "科目未設定";
    }

    function problemUnit(problem) {
      return problem.field || problem.domain || problem.unit || "分野未設定";
    }

    function formatRegisteredDate(problem) {
      const value = problem.registeredAt || problem.createdAt || problem.createdDate || "";
      return value ? String(value).trim() : "";
    }


    function problemRegistrationTime(problem) {
      const value = formatRegisteredDate(problem);
      const match = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?)?$/);
      if (!match) return null;
      const [, year, month, day, hour = "0", minute = "0", second = "0", fraction = "", zone = "+09:00"] = match;
      const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
      if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 ||
          date.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return null;
      const stamp = Date.parse(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T${hour.padStart(2, "0")}:${minute.padStart(2, "0")}:${second.padStart(2, "0")}${fraction}${zone}`);
      return Number.isFinite(stamp) ? stamp : null;
    }

    function sortedProblems(problems) {
      const mode = el("problem-sort").value;
      const sourceIndex = new Map(writingProblems.map((problem, index) => [problem, index]));
      return problems.slice().sort((a, b) => {
        if (mode === "number") {
          return problemNumber(a, sourceIndex.get(a)).localeCompare(problemNumber(b, sourceIndex.get(b)), "ja", { numeric: true }) ||
            sourceIndex.get(a) - sourceIndex.get(b);
        }
        const aTime = problemRegistrationTime(a);
        const bTime = problemRegistrationTime(b);
        if (aTime === null && bTime !== null) return 1;
        if (bTime === null && aTime !== null) return -1;
        const difference = aTime === null ? 0 : aTime - bTime;
        return (mode === "oldest" ? difference : -difference) || sourceIndex.get(a) - sourceIndex.get(b);
      });
    }

    function problemNumber(problem, index) {
      const raw = problem.problemNumber || problem.number || problem.no || "";
      const value = raw || (Number.isFinite(Number(problem.order)) ? String(Math.max(1, Number(problem.order) / 10)) : String((index || 0) + 1));
      const digits = String(value).replace(/\D/g, "");
      return digits ? digits.padStart(4, "0") : String(value || "").trim();
    }

    function problemTitle(problem) {
      const title = problem.title || problem.problemTitle || "";
      if (title) return title;
      const unitTitle = [problemUnit(problem), problem.subunit].filter(Boolean).join(" / ");
      if (unitTitle) return unitTitle;
      return String(problem.prompt || problem.problemId || "問題").slice(0, 32);
    }

    function normalizeEvaluationLabel(value) {
      const s = String(value || "").trim().toUpperCase();
      const normalized = s.replace(/[’`]/g, "'");
      if (normalized === "S") return "A";
      return ["A", "A'", "B", "C", "F"].includes(normalized) ? normalized : "-";
    }

    function normalizeAssignmentType(value) {
      const s = String(value || "").trim();
      if (["感想", "授業振り返り", "振り返り", "説明", "理由説明", "考察", "意見", "要約"].includes(s)) return s;
      return "記述";
    }

    function activeAssignmentType(feedback = {}) {
      return normalizeAssignmentType(feedback.assignmentType || (selectedProblem && selectedProblem.assignmentType) || "");
    }

    function isImpressionTask(type) {
      return normalizeAssignmentType(type) === "感想";
    }

    function evaluationStars(value) {
      const count = { A: 5, "A'": 4, B: 3, C: 2, F: 1 }[normalizeEvaluationLabel(value)] || 0;
      return count ? "★".repeat(count) : "";
    }

    function evaluationDisplay(value) {
      // UI evaluation displays must use only the final `evaluation` field.
      // `aiEvaluation`, `scoreEvaluation`, and `finalEvaluation` are audit fields.
      const evaluation = normalizeEvaluationLabel(value);
      const stars = evaluationStars(evaluation);
      return stars ? `${evaluation} ${stars}` : evaluation;
    }

    function uniqueSorted(values) {
      return Array.from(new Set(values.filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), "ja"));
    }

    function displayGradeChoiceLabel(grade) {
      const normalized = normalizeGradeKey(grade);
      const labels = { M1: "M1 / 中1", M2: "M2 / 中2", M3: "M3 / 中3", H1: "H1 / 高1", H2: "H2 / 高2", H3: "H3 / 高3" };
      return labels[normalized] || normalized || "未設定";
    }

    function concreteProblemGrades() {
      const grades = (writingProblems || [])
        .flatMap((problem) => splitGradeKeys(problem.grade))
        .filter((grade) => /^M[1-3]$|^H[1-3]$/.test(grade));
      return uniqueSorted(grades);
    }

    function activeLibraryGradeKey() {
      return libraryGradeOverride && libraryGradeOverride !== "all" ? libraryGradeOverride : activeGradeKey();
    }

    function gradeFilteredProblems() {
      const grade = activeLibraryGradeKey();
      if (libraryGradeOverride === "all") return writingProblems || [];
      if (!grade) return [];
      return (writingProblems || []).filter((problem) => problemAppliesToGrade(problem.grade, grade));
    }

    function visibleProblems() {
      const query = String(selectedSearchQuery || "").trim().toLocaleLowerCase("ja");
      return gradeFilteredProblems().filter((problem) => {
        if (selectedSubjectFilter !== "all" && problemSubject(problem) !== selectedSubjectFilter) return false;
        if (selectedUnitFilter !== "all" && problemUnit(problem) !== selectedUnitFilter) return false;
        if (featuredOnly && !problem.featured) return false;
        if (query) {
          const searchable = [problemNumber(problem, 0), problemTitle(problem), problemSubject(problem), problemUnit(problem), problem.subunit, problem.prompt]
            .filter(Boolean).join(" ").toLocaleLowerCase("ja");
          if (!searchable.includes(query)) return false;
        }
        return true;
      });
    }

    function renderProblemFilters() {
      const grade = activeLibraryGradeKey();
      const gradeLabel = libraryGradeOverride === "all"
        ? "全学年"
        : libraryGradeOverride
          ? `${displayGradeChoiceLabel(libraryGradeOverride)}`
          : (grade || "未設定");
      el("active-grade-filter").textContent = gradeLabel;
      renderGradeUnlockSelect();
      const byGrade = gradeFilteredProblems();
      const hasFeatured = byGrade.some((problem) => !!problem.featured);
      if (!hasFeatured) featuredOnly = false;
      const featuredButton = el("featured-filter");
      featuredButton.classList.toggle("hidden", !hasFeatured);
      featuredButton.classList.toggle("bg-amber-400/25", featuredOnly);
      featuredButton.textContent = featuredOnly ? "★ 今日の1題を表示中" : "★ 今日の1題";
      el("problem-search").value = selectedSearchQuery;
      const subjects = uniqueSorted(byGrade.map(problemSubject));
      if (selectedSubjectFilter !== "all" && !subjects.includes(selectedSubjectFilter)) {
        selectedSubjectFilter = "all";
        selectedUnitFilter = "all";
      }
      el("subject-filter").innerHTML = `<option value="all">すべての科目</option>` + subjects.map((subject) => `<option value="${escapeHtml(subject)}">${escapeHtml(subject)}</option>`).join("");
      el("subject-filter").value = selectedSubjectFilter;

      const bySubject = selectedSubjectFilter === "all" ? [] : byGrade.filter((problem) => problemSubject(problem) === selectedSubjectFilter);
      const units = uniqueSorted(bySubject.map(problemUnit));
      if (selectedUnitFilter !== "all" && !units.includes(selectedUnitFilter)) selectedUnitFilter = "all";
      el("unit-filter").classList.toggle("hidden", selectedSubjectFilter === "all");
      el("unit-filter").innerHTML = `<option value="all">すべての分野</option>` + units.map((unit) => `<option value="${escapeHtml(unit)}">${escapeHtml(unit)}</option>`).join("");
      el("unit-filter").value = selectedUnitFilter;
    }

    function clearSelectedProblem() {
      if (!detachAnswerDraft()) return;
      selectedProblem = null;
      el("empty-state").classList.remove("hidden");
      el("writing-area").classList.add("hidden");
      el("message").classList.add("hidden");
      renderPeerExamples([]);
      renderFeedback({ initial: true, evaluation: "-", overall: "問題を選び、回答を送信するとここにフィードバックが表示されます。" });
    }

    function renderProblems(options = {}) {
      const preserveProblemId = options && typeof options === "object"
        ? String(options.preserveProblemId || (selectedProblem && selectedProblem.problemId) || "")
        : String((selectedProblem && selectedProblem.problemId) || "");
      renderProblemFilters();
      const list = el("problem-list");
      list.innerHTML = "";
      const problems = sortedProblems(visibleProblems());
      const totalForGrade = gradeFilteredProblems().length;
      el("task-count").textContent = `${problems.length} / ${totalForGrade} tasks`;
      if (!problems.length) {
        list.innerHTML = `<div class="text-sm text-slate-400 rounded-2xl border border-slate-800 bg-slate-950/40 p-4">選択中の学年・科目・分野で表示できる記述問題がありません。</div>`;
        if (!options.preserveMissing || !selectedProblem) clearSelectedProblem();
        else {
          selectedProblem.personalStateUnknown = true;
          updateFeedbackButtonState();
        }
        return;
      }
      problems.forEach((problem, index) => {
        const button = document.createElement("button");
        button.className = "problem-card rounded-2xl p-4 text-left w-full";
        button.dataset.problemId = problem.problemId;
        const bestText = problem.personalStateUnknown ? "履歴未取得" : problem.bestEvaluation ? `${escapeHtml(evaluationDisplay(problem.bestEvaluation))}${problem.bestEvaluationDate ? ` / ${escapeHtml(problem.bestEvaluationDate)}` : ""}` : "未挑戦";
        const attemptsText = problem.personalStateUnknown ? "提出回数 未取得" : (problem.attemptsUnlimited || Number(problem.maxAttempts || 0) === 0)
          ? `試行 ${Number(problem.attemptCount || 0)}回`
          : `試行 ${Number(problem.attemptCount || 0)} / ${problem.maxAttempts || writingConfig.writingMaxAttemptsPerProblem || usage.maxAttemptsPerProblem || 3}`;
        const registered = formatRegisteredDate(problem);
        const number = problemNumber(problem, writingProblems.indexOf(problem));
        button.innerHTML = `
          <div class="flex justify-between gap-3 mb-2">
            <span class="text-[10px] text-cyan-200 font-black">${libraryGradeOverride ? `${escapeHtml(normalizeGradeKey(problem.grade) || problem.grade || "学年未設定")} / ` : ""}${escapeHtml(problemSubject(problem))} / ${escapeHtml(problemUnit(problem))}</span>
            ${registered ? `<span class="shrink-0 text-[10px] text-slate-500 font-bold">${escapeHtml(registered)}</span>` : ""}
          </div>
          <div class="flex items-center gap-2">
            <span class="shrink-0 rounded-lg border border-cyan-300/30 bg-cyan-400/10 px-2 py-1 font-tech text-[10px] font-black text-cyan-100">${escapeHtml(number)}</span>
            <div class="problem-card-text min-w-0 truncate font-black leading-relaxed">${escapeHtml(problemTitle(problem))}</div>
          </div>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span class="flex min-w-0 flex-wrap items-center gap-2">${bestText}</span>
            <span>${escapeHtml(attemptsText)}</span>
          </div>
        `;
        button.addEventListener("click", () => selectProblem(problem.problemId));
        list.appendChild(button);
      });
      const matchingSelectedProblem = preserveProblemId
        ? problems.find((problem) => problem.problemId === preserveProblemId)
        : null;
      if (matchingSelectedProblem) {
        selectProblem(matchingSelectedProblem.problemId, { keepMessage: true, keepPeerExamples: true });
      } else if (options.preserveMissing && selectedProblem) {
        selectedProblem.personalStateUnknown = true;
        renderLimits();
        updateFeedbackButtonState();
      } else {
        clearSelectedProblem();
      }
      renderHistoryControls();
    }

    function handleGradeFilterTap() {
      const now = Date.now();
      gradeTapCount = now - lastGradeTapAt > 1800 ? 1 : gradeTapCount + 1;
      lastGradeTapAt = now;
      if (gradeTapCount < 5) return;
      gradeTapCount = 0;
      const select = el("grade-unlock-select");
      renderGradeUnlockSelect();
      select.classList.remove("hidden");
      select.focus();
      showMessage("表示する学年を選択できます。", "info");
    }

    function renderGradeUnlockSelect() {
      const select = el("grade-unlock-select");
      if (!select) return;
      const current = libraryGradeOverride || "profile";
      const grades = concreteProblemGrades();
      select.innerHTML = [
        `<option value="profile">選択中の学年だけ</option>`,
        `<option value="all">全学年</option>`,
        ...grades.map((grade) => `<option value="${escapeHtml(grade)}">${escapeHtml(displayGradeChoiceLabel(grade))}</option>`)
      ].join("");
      select.value = Array.from(select.options).some((option) => option.value === current) ? current : "profile";
    }

    async function applyGradeUnlockSelection(value) {
      const selected = String(value || "profile");
      libraryGradeOverride = selected === "profile" ? "" : selected;
      selectedSubjectFilter = "all";
      selectedUnitFilter = "all";
      const label = libraryGradeOverride === "all" ? "全学年" : libraryGradeOverride ? displayGradeChoiceLabel(libraryGradeOverride) : "選択中の学年";
      showMessage(`${label}の問題を読み込んでいます。`, "info");
      const synced = await syncWriting({
        preserveProblemId: selectedProblem && selectedProblem.problemId,
        problemGradeScope: selected === "profile" ? "" : selected
      });
      if (synced) showMessage(`${label}の問題を表示します。`, "info");
    }

    function renderHistoryControls() {
      const select = el("history-problem-filter");
      if (!select) return;
      const current = select.value || "all";
      select.innerHTML = `<option value="all">すべての問題</option>` + (writingProblems || []).map((problem) => {
        const label = `${problem.unit || "単元未設定"}: ${problem.prompt || problem.problemId}`;
        return `<option value="${escapeHtml(problem.problemId)}">${escapeHtml(label)}</option>`;
      }).join("");
      select.value = Array.from(select.options).some((option) => option.value === current) ? current : "all";
    }

    function selectProblem(problemId, options = {}) {
      if (feedbackSubmitting && (!selectedProblem || selectedProblem.problemId !== problemId)) {
        showMessage("現在確認中です。フィードバックが完了してから問題を切り替えてください。", "working");
        return;
      }
      const nextProblem = writingProblems.find((p) => p.problemId === problemId) || null;
      if (!nextProblem) return;
      const nextKey = draftStorageKey(problemId);
      if ((!activeDraft || activeDraft.key !== nextKey) && !detachAnswerDraft()) return;
      selectedProblem = nextProblem;
      if (!selectedProblem) return;
      if (!activeDraft && nextKey) loadAnswerDraft();
      updateAnswerInputGate();
      document.querySelectorAll(".problem-card").forEach((card) => card.classList.toggle("active", card.dataset.problemId === problemId));
      el("empty-state").classList.add("hidden");
      el("writing-area").classList.remove("hidden");
      if (!options.keepMessage) el("message").classList.add("hidden");
      const registered = formatRegisteredDate(selectedProblem);
      el("selected-unit").textContent = `${problemNumber(selectedProblem, 0)} ${problemTitle(selectedProblem)}`;
      el("selected-grade").textContent = selectedProblem.grade || "学年未設定";
      el("max-chars").textContent = `${selectedProblem.maxChars || writingConfig.writingMaxChars}字まで`;
      el("registered-date").textContent = registered ? `登録日 ${registered}` : "";
      el("registered-date").classList.toggle("hidden", !registered);
      setTexText("prompt", selectedProblem.prompt);
      renderProblemImage(selectedProblem.image || null);
      if (!feedbackSubmitting) void displaySelectedFeedback(selectedProblem);
      if (!options.keepPeerExamples) renderPeerExamples([]);
      updateCharCount();
      updateRestoreDraftButton();
      renderLimits();
      updateFeedbackButtonState();
    }

    let olderFeedbackRead = null;
    async function displaySelectedFeedback(problem) {
      const owner = userId(), pid = problem.problemId;
      const empty = overall => renderFeedback({ initial: true, evaluation: "-", overall });
      if (!isProfileReady() || !owner || syncedUserId !== owner) return empty("本人の履歴はまだ取得できていません。");
      const latest = writingHistory.filter(item => item.problemId === pid)
        .sort((a, b) => (b.submittedAtMs || historyTimeValue(b)) - (a.submittedAtMs || historyTimeValue(a)))[0];
      if (latest) return renderFeedback(latest);
      if (!problem.personalStateUnknown && !problem.bestEvaluation && !Number(problem.attemptCount)) return empty("この問題の提出履歴はありません。");
      empty("保存済みのフィードバックを読み込んでいます。");
      const revision = feedbackRevision, history = writingHistory;
      const active = () => isProfileReady() && userId() === owner && syncedUserId === owner && selectedProblem?.problemId === pid && !feedbackSubmitting && feedbackRevision === revision && writingHistory === history;
      try {
        if (!olderFeedbackRead || olderFeedbackRead.owner !== owner || olderFeedbackRead.history !== history || olderFeedbackRead.revision !== revision) {
          olderFeedbackRead = { owner, history, revision, promise: fetchJson({action:"historyExport", feedbackDisplay:true, printLatest:true, id:SPREADSHEET_ID, userId:owner, schoolCode:userSchoolCode(), userClass:el("user-class").value.trim(), userNumber:el("user-number").value.trim(), userName:normalizeUserName(el("user-name").value)}) };
        }
        const data = await olderFeedbackRead.promise;
        if (!active()) return;
        if (!data.success || data.userId !== owner || data.historySelection !== "latest" || data.historyComplete !== true || !Array.isArray(data.history)) throw Error();
        const item = data.history.find(row => row.problemId === pid);
        if (item) renderFeedback(item); else empty("この問題の評価済み履歴はありません。");
      } catch {
        if (active()) { olderFeedbackRead = null; empty("保存済みのフィードバックを取得できませんでした。"); }
      }
    }

    function renderProblemImage(image) {
      const box = el("image-box");
      const img = el("problem-image");
      const caption = el("image-caption");
      const hasImage = !!(image && image.url);
      box.classList.toggle("hidden", !hasImage);
      if (!hasImage) {
        img.removeAttribute("src");
        img.alt = "";
        caption.textContent = "";
        return;
      }
      img.src = image.url;
      img.alt = image.alt || "問題画像";
      caption.textContent = image.description || image.alt || "";
    }

    function updateCharCount() {
      const max = selectedProblem ? selectedProblem.maxChars : writingConfig.writingMaxChars;
      const count = el("answer").value.length;
      el("char-count").textContent = `${count} / ${max}`;
      el("char-count").className = count > max ? "text-xs text-rose-300 font-bold" : "text-xs text-slate-400";
      updateFeedbackButtonState();
    }

    function handleAnswerInput() {
      if (selectedProblem) resetOwnWordsConfirmation(selectedProblem.problemId);
      saveAnswerDraft();
      updateCharCount();
      updateRestoreDraftButton();
    }

    function updateFeedbackButtonState() {
      updateRecoveryButton();
      const button = el("feedback-btn");
      if (!button) return;
      const locked = Date.now() < feedbackButtonLockedUntil;
      const unlimited = selectedProblem && (selectedProblem.attemptsUnlimited || Number(selectedProblem.maxAttempts || 0) === 0);
      const limitReached = !!(selectedProblem && !unlimited && Number(selectedProblem.attemptsRemaining || 0) <= 0);
      const blocked = !isProfileReady() || syncedUserId !== userId() || !selectedProblem || selectedProblem.personalStateUnknown || feedbackSubmitting || locked;
      button.disabled = blocked;
      updateFeedbackClock();
      button.classList.toggle("opacity-60", blocked);
      button.classList.toggle("cursor-not-allowed", blocked);
      button.innerHTML = feedbackSubmitting
        ? `<i class="fa-solid fa-spinner fa-spin"></i> 現在確認中です`
        : limitReached
          ? `<i class="fa-solid fa-circle-exclamation"></i> フィードバック回数上限です`
          : `<i class="fa-solid fa-comments"></i> フィードバックを見る`;
    }

    function feedbackAttemptLimitMessage(problem = selectedProblem) {
      const maxAttempts = Number(problem && problem.maxAttempts) || Number(writingConfig.writingMaxAttemptsPerProblem) || 3;
      const attemptCount = Math.max(0, Number(problem && problem.attemptCount) || 0);
      return `この問題はフィードバック回数の上限です。最大${maxAttempts}回までで、現在${attemptCount}回提出済みです。`;
    }

    function lockFeedbackButton(ms = 6000) {
      feedbackButtonLockedUntil = Date.now() + ms;
      if (feedbackButtonLockTimer) clearTimeout(feedbackButtonLockTimer);
      updateFeedbackButtonState();
      feedbackButtonLockTimer = setTimeout(() => {
        feedbackButtonLockedUntil = 0;
        feedbackButtonLockTimer = null;
        updateFeedbackButtonState();
      }, ms);
    }

    function feedbackDuplicateSignature(answer) {
      const problemId = selectedProblem ? selectedProblem.problemId : "";
      return [
        userId(),
        problemId,
        normalizeSubmittedAnswer(answer)
      ].join("::");
    }

    function normalizeSubmittedAnswer(answer) {
      return String(answer || "").replace(/\s+/g, " ").trim();
    }

    function isDuplicateFeedbackSubmission(signature, windowMs = 20000) {
      return !!signature && signature === recentFeedbackSignature && Date.now() - recentFeedbackSignatureAt < windowMs;
    }

    function rememberFeedbackSubmission(signature) {
      recentFeedbackSignature = signature;
      recentFeedbackSignatureAt = Date.now();
    }

    function rememberSuccessfulFeedback(problemId, answer) {
      if (!problemId) return;
      lastSuccessfulFeedbackByProblem[`${userId()}:${problemId}`] = normalizeSubmittedAnswer(answer);
    }

    function latestSuccessfulAnswerForProblem(problemId) {
      const cached = lastSuccessfulFeedbackByProblem[`${userId()}:${problemId}`];
      if (cached) return cached;
      const item = (writingHistory || []).find((historyItem) => (
        historyItem &&
        historyItem.problemId === problemId &&
        historyItem.answer
      ));
      return item ? normalizeSubmittedAnswer(item.answer) : "";
    }

    function isUnchangedSinceLastFeedback(problemId, answer) {
      if (!problemId) return false;
      const previousAnswer = latestSuccessfulAnswerForProblem(problemId);
      return !!previousAnswer && previousAnswer === normalizeSubmittedAnswer(answer);
    }

    function currentPasteStatus() {
      const problemId = selectedProblem ? selectedProblem.problemId : "";
      if (!problemId) return { detected: false, longPaste: false, charCount: 0, confirmed: false };
      if (!pasteStatusByProblem[problemId]) {
        pasteStatusByProblem[problemId] = { detected: false, longPaste: false, charCount: 0, confirmed: false };
      }
      return pasteStatusByProblem[problemId];
    }

    function resetOwnWordsConfirmation(problemId) {
      if (!problemId || !pasteStatusByProblem[problemId]) return;
      pasteStatusByProblem[problemId].confirmed = false;
    }

    function markAnswerPaste(event) {
      const text = event.clipboardData ? event.clipboardData.getData("text") : "";
      const pastedLength = String(text || "").trim().length;
      const status = currentPasteStatus();
      status.detected = true;
      status.charCount = Math.max(Number(status.charCount || 0), pastedLength);
      if (pastedLength >= 50) {
        status.longPaste = true;
        status.confirmed = false;
      }
      setTimeout(() => {
        saveAnswerDraft();
        updateRestoreDraftButton();
        updateFeedbackButtonState();
      }, 0);
    }

    function draftStorageKey(problemId = selectedProblem && selectedProblem.problemId) {
      if (!problemId || !isProfileReady()) return "";
      return userSchoolCode() === "M2"
        ? `${DRAFT_STORAGE_PREFIX}${SPREADSHEET_ID}:${userId()}:${problemId}`
        : `${DRAFT_STORAGE_PREFIX}${userId()}:${problemId}`;
    }

    function legacyDraftCandidates() {
      if (!selectedProblem || !isProfileReady() || userSchoolCode() !== "M2") return [];
      const candidates = [];
      for (const uid of ownedLegacyUserIds()) {
        const key = `${DRAFT_STORAGE_PREFIX}${uid}:${selectedProblem.problemId}`;
        const raw = writingEdge.localStorage.getItem(key);
        if (!raw) continue;
        try {
          const draft = parseAnswerDraft(raw);
          if (draft) candidates.push({ key, uid, raw, draft });
        } catch (err) { /* Preserve malformed legacy entries without importing them. */ }
      }
      return candidates;
    }

    function updateLegacyDraftCandidates() {
      let panel = el("legacy-draft-panel");
      if (!panel) {
        panel = document.createElement("div");
        panel.id = "legacy-draft-panel";
        panel.className = "hidden flex flex-wrap gap-2 items-center mt-2";
        const select = document.createElement("select");
        select.id = "legacy-draft-select";
        select.setAttribute("aria-label", "取り込む旧下書き");
        select.className = "min-w-0 max-w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-2 text-xs";
        const button = document.createElement("button");
        button.id = "import-legacy-draft-btn";
        button.type = "button";
        button.className = "border border-cyan-300/25 text-cyan-100 rounded-lg px-3 py-2 text-xs";
        button.textContent = "旧下書きを取り込む";
        button.addEventListener("click", importLegacyDraft);
        panel.append(select, button);
        el("draft-status").parentElement.after(panel);
      }
      panel.classList.add("hidden");
      const select = el("legacy-draft-select");
      select.replaceChildren();
      try {
        const candidates = legacyDraftCandidates();
        if (!candidates.length) return;
        const placeholder = document.createElement("option");
        placeholder.value = "";
        placeholder.textContent = "旧下書きを選択";
        select.appendChild(placeholder);
        candidates.forEach(candidate => {
          const option = document.createElement("option");
          option.value = candidate.key;
          option.textContent = `${candidate.uid} / ${new Date(candidate.draft.updatedAt).toLocaleString("ja-JP")} / ${candidate.draft.text.slice(0, 32)}`;
          select.appendChild(option);
        });
        panel.classList.remove("hidden");
        const occupied = !activeDraft || activeDraft.raw !== null || activeDraft.dirty || !!el("answer").value ||
          writingEdge.localStorage.getItem(activeDraft.key) !== null;
        el("import-legacy-draft-btn").disabled = occupied;
        el("import-legacy-draft-btn").title = occupied ? "現在の下書きは上書きしません" : "選択した旧下書きをコピー";
      } catch (err) {
        setDraftStatus("旧下書きを確認できません。保存済みの内容は変更していません", true);
      }
    }

    function importLegacyDraft() {
      try {
        const candidate = legacyDraftCandidates().find(item => item.key === el("legacy-draft-select").value);
        if (!candidate || !activeDraft) return;
        if (activeDraft.raw !== null || activeDraft.dirty || el("answer").value || writingEdge.localStorage.getItem(activeDraft.key) !== null) {
          return setDraftStatus("現在の下書きは上書きしません", true);
        }
        if (!window.confirm(`${candidate.uid} の旧下書きをコピーしますか？旧下書きはそのまま残ります。`)) return;
        // Check again after confirmation; another tab may have created a draft.
        if (writingEdge.localStorage.getItem(activeDraft.key) !== null) return setDraftStatus("別の画面の下書きは上書きしません", true);
        writingEdge.localStorage.setItem(activeDraft.key, candidate.raw);
        if (writingEdge.localStorage.getItem(activeDraft.key) !== candidate.raw) throw new Error("Draft readback failed");
        loadAnswerDraft();
        updateCharCount();
        updateRestoreDraftButton();
        updateLegacyDraftCandidates();
        setDraftStatus("旧下書きをコピーしました。元の下書きは残しています");
      } catch (err) {
        setDraftStatus("旧下書きを取り込めません。元の下書きは残しています", true);
      }
    }

    function parseAnswerDraft(raw) {
      if (raw === null) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.text !== "string" || parsed.text.length > 200000 ||
          !Number.isFinite(parsed.updatedAt) || parsed.updatedAt < 0) throw new Error("Invalid draft");
      const paste = parsed.paste || {};
      return { text: parsed.text, updatedAt: parsed.updatedAt, paste: {
        detected: paste.detected === true, longPaste: paste.longPaste === true,
        charCount: Number.isFinite(paste.charCount) && paste.charCount >= 0 ? paste.charCount : 0,
        confirmed: false
      } };
    }

    function setDraftStatus(text, failed = false) {
      const status = el("draft-status");
      if (!status) return;
      status.textContent = text;
      status.className = `text-xs break-words ${failed ? "text-rose-300" : "text-slate-400"}`;
    }

    function loadAnswerDraft() {
      const key = draftStorageKey();
      if (!key) return;
      const previous = draftSessions.get(key);
      activeDraft = previous || { key, problemId: selectedProblem.problemId, raw: undefined, text: "", paste: {}, dirty: false };
      draftSessions.set(key, activeDraft);
      try {
        if (!activeDraft.dirty) {
          const raw = writingEdge.localStorage.getItem(key);
          const draft = parseAnswerDraft(raw);
          Object.assign(activeDraft, { raw, text: draft ? draft.text : "", paste: draft ? draft.paste : {}, updatedAt: draft ? draft.updatedAt : 0 });
        }
        setDraftStatus(activeDraft.dirty ? "未保存の下書きがあります" : activeDraft.updatedAt ? "端末の下書きを復元しました" : "下書きなし", activeDraft.dirty);
      } catch (err) {
        setDraftStatus("下書きを読み込めません。端末への保存は未確認です", true);
      }
      el("answer").value = activeDraft.text;
      pasteStatusByProblem[activeDraft.problemId] = { detected: false, longPaste: false, charCount: 0, ...activeDraft.paste, confirmed: false };
      updateLegacyDraftCandidates();
    }

    function saveAnswerDraft(force = false) {
      if (!activeDraft) return true;
      activeDraft.text = el("answer").value;
      activeDraft.paste = { ...currentPasteStatus(), confirmed: false };
      try {
        const previous = parseAnswerDraft(activeDraft.raw === undefined ? null : activeDraft.raw);
        const oldPaste = previous ? previous.paste : { detected: false, longPaste: false, charCount: 0 };
        const changed = activeDraft.text !== (previous ? previous.text : "") ||
          ["detected", "longPaste", "charCount"].some((field) => activeDraft.paste[field] !== oldPaste[field]);
        if (!changed && !force) {
          activeDraft.dirty = false;
          return true;
        }
        activeDraft.dirty = true;
        const latest = writingEdge.localStorage.getItem(activeDraft.key);
        if (latest !== activeDraft.raw && !force) {
          setDraftStatus("別の画面で下書きが変わりました。保存先は上書きしていません", true);
          updateRestoreDraftButton();
          return false;
        }
        const updatedAt = Date.now();
        const raw = JSON.stringify({ version: 2, text: activeDraft.text, paste: activeDraft.paste, updatedAt });
        writingEdge.localStorage.setItem(activeDraft.key, raw);
        if (writingEdge.localStorage.getItem(activeDraft.key) !== raw) throw new Error("Draft readback failed");
        Object.assign(activeDraft, { raw, updatedAt, dirty: false });
        setDraftStatus(`端末に保存済み ${new Date(updatedAt).toLocaleTimeString("ja-JP")}`);
        return true;
      } catch (err) {
        activeDraft.dirty = true;
        setDraftStatus("端末に保存できません。画面を閉じずに文章を控えてください", true);
        return false;
      }
    }

    function saveAnswerDraftManually() {
      if (saveAnswerDraft()) return;
      try {
        if (activeDraft && writingEdge.localStorage.getItem(activeDraft.key) !== activeDraft.raw &&
            window.confirm("別の画面で保存した下書き、または読み込めなかった下書きを、今の文章で上書きしますか？")) {
          saveAnswerDraft(true);
        }
      } catch (err) { /* The failure is already visible beside the save button. */ }
    }

    function detachAnswerDraft(clearRestore = false) {
      if (activeDraft && !saveAnswerDraft()) return false;
      activeDraft = null;
      el("answer").value = "";
      if (clearRestore) lastClearedAnswer = null;
      pasteStatusByProblem = {};
      setDraftStatus("");
      updateRestoreClearButton();
      return true;
    }

    function updateRestoreDraftButton() {
      const button = el("restore-draft-btn");
      if (!button) return;
      let different = false;
      try {
        const draft = activeDraft && parseAnswerDraft(writingEdge.localStorage.getItem(activeDraft.key));
        different = !!(draft && draft.text !== el("answer").value);
      } catch (err) { /* Do not mask a storage error with a success status. */ }
      button.classList.toggle("hidden", !different);
    }

    function restoreAnswerDraft() {
      if (!activeDraft) return;
      try {
        const raw = writingEdge.localStorage.getItem(activeDraft.key);
        const draft = parseAnswerDraft(raw);
        if (!draft) return;
        if (el("answer").value && el("answer").value !== draft.text &&
            !window.confirm("今の文章を、端末に保存された下書きに置き換えますか？")) return;
        Object.assign(activeDraft, draft, { raw, dirty: false });
        el("answer").value = draft.text;
        pasteStatusByProblem[activeDraft.problemId] = { ...draft.paste, confirmed: false };
        updateCharCount();
        updateRestoreDraftButton();
        setDraftStatus("端末の下書きを復元しました");
      } catch (err) {
        setDraftStatus("下書きを読み込めません。今の文章は変更していません", true);
      }
    }

    function updateRestoreClearButton() {
      const button = el("restore-clear-btn");
      if (!button) return;
      button.classList.toggle("hidden", !(lastClearedAnswer && lastClearedAnswer.text));
    }

    function clearAnswerWithConfirmation() {
      const answer = el("answer");
      const text = answer.value;
      if (!text.trim()) {
        showMessage("消す回答がありません。", "info");
        return;
      }
      showMessage("回答を消す前に確認してください。", "info");
      if (!window.confirm("本当に消しますか？")) return;
      lastClearedAnswer = {
        text,
        paste: { ...currentPasteStatus(), confirmed: false },
        problemId: selectedProblem ? selectedProblem.problemId : "",
        clearedAt: Date.now()
      };
      answer.value = "";
      saveAnswerDraft();
      renderPeerExamples([]);
      updateCharCount();
      updateRestoreClearButton();
      updateRestoreDraftButton();
      showMessage("回答を消しました。必要なら Restore で戻せます。", "ok");
    }

    function restoreClearedAnswer() {
      if (!lastClearedAnswer || !lastClearedAnswer.text) {
        showMessage("戻せる回答がありません。", "info");
        updateRestoreClearButton();
        return;
      }
      const targetProblemId = lastClearedAnswer.problemId;
      if (!targetProblemId || !writingProblems.some((problem) => problem.problemId === targetProblemId)) {
        showMessage("元の問題が現在の一覧にないため、回答は戻していません。", "error");
        return;
      }
      if (targetProblemId && (!selectedProblem || selectedProblem.problemId !== targetProblemId)) {
        const exists = writingProblems.some((problem) => problem.problemId === targetProblemId);
        if (exists) selectProblem(targetProblemId, { keepMessage: true, keepPeerExamples: true });
      }
      if (!selectedProblem || selectedProblem.problemId !== targetProblemId || !activeDraft) return;
      el("answer").value = lastClearedAnswer.text;
      if (selectedProblem) pasteStatusByProblem[selectedProblem.problemId] = { ...lastClearedAnswer.paste, confirmed: false };
      lastClearedAnswer = null;
      saveAnswerDraft();
      updateCharCount();
      updateRestoreClearButton();
      updateRestoreDraftButton();
      showMessage("消した回答を戻しました。", "ok");
    }

    function writingReadScope() {
      return userSchoolCode() === "M2" ? "M2" : libraryGradeOverride || userSchoolCode() || "M2";
    }

    function problemCacheKey(scope = writingReadScope()) {
      return `writingQuestions:v1:${SPREADSHEET_ID}:${GAS_URL}:${scope}`;
    }

    function publicProblems(problems) {
      if (!Array.isArray(problems) || problems.length > 2000) throw new Error("問題一覧の形式を確認できません。");
      const ids = new Set();
      return problems.map(problem => {
        if (!problem || typeof problem.problemId !== "string" || !problem.problemId || problem.problemId.length > 200 ||
            ids.has(problem.problemId) || typeof problem.prompt !== "string" || problem.prompt.length > 100000 ||
            !Number.isFinite(problem.maxChars) || problem.maxChars <= 0 || problem.maxChars > 100000) {
          throw new Error("問題の応答が不完全です。保存済みの問題は更新していません。");
        }
        ids.add(problem.problemId);
        const item = { problemId: problem.problemId, prompt: problem.prompt, maxChars: problem.maxChars, personalStateUnknown: true };
        for (const key of ["problemNumber", "title", "icon", "problemBank", "grade", "subject", "unit", "subunit", "registeredAt", "assignmentType"]) {
          if (typeof problem[key] === "string" || typeof problem[key] === "number") item[key] = problem[key];
        }
        if (Number.isFinite(problem.order)) item.order = problem.order;
        item.featured = problem.featured === true;
        if (problem.image && typeof problem.image.url === "string" && /^https?:\/\//i.test(problem.image.url)) {
          item.image = { url: problem.image.url, alt: String(problem.image.alt || ""), description: String(problem.image.description || "") };
        }
        return item;
      });
    }

    function setReadingStatus(state) {
      readingState = state;
      const node = el("reading-status");
      if (!node) return;
      const saved = problemCacheTime ? new Date(problemCacheTime).toLocaleString("ja-JP") : "未保存";
      node.textContent = `${state} / 問題の保存日時: ${saved}${problemCacheWarning ? ` / ${problemCacheWarning}` : ""}`;
    }

    function saveProblemCache(problems, key) {
      try {
        const snapshot = { version: 1, key, savedAt: Date.now(), problems: publicProblems(problems) };
        const raw = JSON.stringify(snapshot);
        if (raw.length > 3000000) throw new Error("capacity");
        if (!preferenceStorage.setItem(key, raw) || preferenceStorage.getItem(key) !== raw) throw new Error("storage");
        problemCacheTime = snapshot.savedAt;
        problemCacheWarning = "";
      } catch (err) {
        problemCacheWarning = "端末への問題保存は未完了";
      }
    }

    function restoreProblemCache() {
      try {
        const key = problemCacheKey(), raw = preferenceStorage.getItem(key);
        if (!raw || raw.length > 3000000) return false;
        const saved = JSON.parse(raw);
        if (saved.version !== 1 || saved.key !== key || !Number.isFinite(saved.savedAt) || saved.savedAt <= 0 || saved.savedAt > Date.now() + 60000) return false;
        const problems = publicProblems(saved.problems).filter(p => writingReadScope() === "all" || problemAppliesToGrade(p.grade, writingReadScope()));
        if (!problems.length) return false;
        writingProblems = problems;
        problemCacheTime = saved.savedAt;
        problemCacheWarning = "";
        renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId });
        setReadingStatus("端末保存版・履歴は未取得");
        return true;
      } catch (err) { return false; }
    }

    async function refreshWriting() {
      if (refreshWriting.pending) return refreshWriting.pending;
      if (syncRequest) return syncRequest.promise;
      const owner = isProfileReady() ? userId() : "";
      const scope = writingReadScope();
      const cancelRevision = readingCancelRevision;
      const startedAt = Date.now();
      const current = () => readingCancelRevision === cancelRevision && (isProfileReady() ? userId() : "") === owner && writingReadScope() === scope;
      const task = (async () => {
        const questionsReady = await syncWriting({ questionsOnly: true, background: writingProblems.length > 0 });
        if (!current()) return false;
        if (owner && syncedUserId === owner && writingProblems.length) {
          const historyReady = await syncWritingHistory();
          if (current()) setReadingStatus(historyReady
            ? questionsReady ? "問題・取り組みの更新完了" : "取り組み更新完了・問題一覧は未更新"
            : "取り組みの更新未完了・表示済みの記録と回答は保持");
          return questionsReady && historyReady;
        }
        if (!questionsReady && Date.now() - startedAt >= 30000) return false;
        if (isProfileReady() && (questionsReady || writingProblems.length > 0)) return syncWriting({ background: true });
        return questionsReady;
      })();
      refreshWriting.pending = task;
      try { return await task; }
      finally { if (refreshWriting.pending === task) refreshWriting.pending = null; }
    }

    let readRetryTimer = 0, readRetryCount = 0;
    function stopReadRetry() {
      window.clearTimeout(readRetryTimer);
      readRetryTimer = 0;
      readRetryCount = 0;
    }
    function scheduleReadRetry() {
      if (readRetryTimer || readRetryCount >= 5) return;
      const owner = isProfileReady() ? userId() : "", scope = writingReadScope();
      const tick = () => {
        readRetryTimer = 0;
        if (owner !== (isProfileReady() ? userId() : "") || scope !== writingReadScope()) return stopReadRetry();
        if (syncRequest || historyReadRequest || feedbackSubmitting) {
          readRetryTimer = window.setTimeout(tick, 120000);
          return;
        }
        readRetryCount++;
        void syncWriting({ background: true, automaticRetry: true });
      };
      readRetryTimer = window.setTimeout(tick, 120000);
    }
    function cancelWritingRead() {
      stopReadRetry();
      readingCancelRevision++;
      if (syncRequest) syncRequest.controller.abort();
      if (refreshWriting.pending && historyReadRequest) historyReadRequest.controller.abort();
    }

    function applyWritingHistoryResponse(data, owner, sid, pid) {
      if (!data.success || data.historyOnly !== true || data.userId !== owner || data.submissionId !== sid || data.problemId !== pid ||
          !Array.isArray(data.myHistory) || !Array.isArray(data.problemStates)) throw new Error("履歴の応答を確認できません。");
      const ids = new Set();
      for (const item of data.myHistory) {
        if (!item || typeof item.submissionId !== "string" || (item.submissionId && ids.has(item.submissionId)) || typeof item.problemId !== "string" ||
            (sid && (item.submissionId !== sid || item.problemId !== pid))) throw new Error("対象の履歴を照合できません。");
        if (item.submissionId) ids.add(item.submissionId);
      }
      if (sid && data.myHistory.length !== 1) throw new Error("今回の履歴を照合できません。");
      const states = new Map();
      for (const state of data.problemStates) {
        if (!state || typeof state.problemId !== "string" || states.has(state.problemId) || (pid && state.problemId !== pid) ||
            !Number.isInteger(state.attemptCount) || state.attemptCount < 0 || typeof state.bestEvaluation !== "string" || typeof state.bestEvaluationDate !== "string") throw new Error("提出回数の応答を確認できません。");
        states.set(state.problemId, state);
      }
      const receiptOnly = data.receiptOnly === true && !!sid && data.problemStates.length === 0;
      if (sid && !states.has(pid) && !receiptOnly) throw new Error("今回の提出回数を照合できません。");
      if (sid) {
        writingHistory = data.myHistory.concat(writingHistory.filter(item => item.submissionId !== sid));
        writingHistory.sort((a, b) => historyTimeValue(b) - historyTimeValue(a));
        
      } else writingHistory = data.myHistory;
      const update = problem => {
        const state = states.get(problem.problemId);
        if (!state) return;
        problem.attemptCount = state.attemptCount;
        problem.attemptsRemaining = problem.attemptsUnlimited ? null : Math.max(0, Number(problem.maxAttempts || 0) - state.attemptCount);
        problem.bestEvaluation = state.bestEvaluation;
        problem.bestEvaluationDate = state.bestEvaluationDate;
      };
      writingProblems.forEach(update);
      if (selectedProblem) update(selectedProblem);
      renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId, preserveMissing: true });
      renderLimits();
      renderWritingHistory();
      updateFeedbackButtonState();
      el("history-sync-status").textContent = sid ? "今回の履歴を更新しました" : "履歴を更新しました";
      globalThis.writingHistoryReadRevision = Number(globalThis.writingHistoryReadRevision || 0) + 1;
    }

    function applySavedWritingHistory(data, owner, pid, expectedRevision = Number(globalThis.writingHistoryReadRevision || 0)) {
      if (!data.success || data.error || !data.submissionId || !data.savedHistory ||
          (data.submissionStatus && data.submissionStatus !== "completed") ||
          !isProfileReady() || userId() !== owner || syncedUserId !== owner ||
          expectedRevision !== Number(globalThis.writingHistoryReadRevision || 0)) return false;
      try {
        applyWritingHistoryResponse(data.savedHistory, owner, data.submissionId, pid);
        if (historyReadRequest) {
          const old = historyReadRequest;
          historyReadRequest = null;
          old.controller.abort();
          el("history-sync-btn").disabled = false;
          el("history-cancel-btn").classList.add("hidden");
        }
        if (syncRequest && JSON.parse(syncRequest.signature).action === "syncWriting") syncRequest.controller.abort();
        if (data.savedHistory.receiptOnly === true) {
          // The committed item is visible before counts are reconciled. The server still enforces limits.
          void syncWritingHistory({ afterFeedback: true, submissionId: data.submissionId, problemId: pid });
        }
        return true;
      } catch (err) { return false; }
    }

    async function syncWritingHistory(options = {}) {
      if (!isProfileReady() || syncedUserId !== userId()) return false;
      const owner = userId(), revision = feedbackRevision;
      const sid = String(options.submissionId || ""), pid = String(options.problemId || "");
      if (options.afterFeedback && (!sid || !pid)) {
        el("history-sync-status").textContent = "評価は表示済みです。履歴一覧は未更新です。";
        return false;
      }
      const signature = JSON.stringify([owner, sid, pid, revision]);
      if (historyReadRequest && historyReadRequest.signature === signature) return historyReadRequest.promise;
      globalThis.writingHistoryReadRevision = Number(globalThis.writingHistoryReadRevision || 0) + 1;
      if (historyReadRequest) historyReadRequest.controller.abort();
      if (syncRequest && JSON.parse(syncRequest.signature).action === "syncWriting") syncRequest.controller.abort();
      const request = { signature, controller: new AbortController(), promise: null };
      historyReadRequest = request;
      const active = () => historyReadRequest === request && isProfileReady() && userId() === owner && feedbackRevision === revision;
      const status = el("history-sync-status"), button = el("history-sync-btn");
      status.textContent = sid ? "今回の履歴を更新中" : "履歴を更新中";
      button.disabled = true;
      el("history-cancel-btn").classList.remove("hidden");
      request.promise = (async () => {
        try {
          const data = await fetchJsonDirect({ action: "syncWriting", historyOnly: true, id: SPREADSHEET_ID,
            userId: owner, userName: normalizeUserName(el("user-name").value), userClass: el("user-class").value.trim(),
            userNumber: el("user-number").value.trim(), schoolCode: userSchoolCode(), submissionId: sid, problemId: pid,
            knownProblemIds: sid ? [pid] : writingProblems.map(problem => problem.problemId) }, request.controller);
          if (!active() || request.controller.signal.aborted) return false;
          applyWritingHistoryResponse(data, owner, sid, pid);
          return true;
        } catch (err) {
          if (active()) status.textContent = `履歴は更新未完了です。表示済みの評価・回答は保持しています。${err.message}`;
          if (active() && (!request.controller.signal.aborted || err.readTimedOut)) scheduleReadRetry();
          return false;
        } finally {
          if (historyReadRequest === request) {
            historyReadRequest = null;
            button.disabled = false;
            el("history-cancel-btn").classList.add("hidden");
            if (!isProfileReady() || userId() !== owner || feedbackRevision !== revision) status.textContent = "";
          }
        }
      })();
      return request.promise;
    }

    async function syncWriting(options = {}) {
      const params = { action: isProfileReady() && !options.questionsOnly ? "syncWriting" : "getQuestions", id: SPREADSHEET_ID };
      const scope = userSchoolCode() === "M2" ? "M2" : String(options.problemGradeScope || writingReadScope());
      if (scope) params.problemGradeScope = scope;
      if (params.action === "syncWriting") Object.assign(params, {
        userId: userId(), userName: normalizeUserName(el("user-name").value),
        userClass: el("user-class").value.trim(), userNumber: el("user-number").value.trim(),
        schoolCode: userSchoolCode(), ...themePayload()
      });
      if (params.userId && typeof historyReadRequest !== "undefined" && historyReadRequest) historyReadRequest.controller.abort();
      const signature = JSON.stringify(params);
      if (syncRequest && syncRequest.signature === signature && syncRequest.feedbackRevision === feedbackRevision && !options.force) return syncRequest.promise;
      if (params.userId) globalThis.writingHistoryReadRevision = Number(globalThis.writingHistoryReadRevision || 0) + 1;
      // A changed profile supersedes the anonymous/previous user's request.
      if (syncRequest) syncRequest.controller.abort();
      const preserveProblemId = String(options.preserveProblemId || (selectedProblem && selectedProblem.problemId) || "");
      const request = { signature, feedbackRevision, controller: new AbortController(), promise: null, failed: false };
      const quiet = !!options.background || feedbackSubmitting;
      const cacheKey = problemCacheKey(scope || userSchoolCode() || "all");
      const requestOwner = isProfileReady() ? userId() : "";
      syncRequest = request;
      syncSubmitting = true;
      if (params.userId && syncedUserId !== params.userId) {
        writingHistory = [];
        writingProblems = publicProblems(writingProblems);
        if (selectedProblem) selectedProblem = writingProblems.find(p => p.problemId === selectedProblem.problemId) || { ...selectedProblem, personalStateUnknown: true };
        renderWritingHistory();
        renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId, preserveMissing: true });
      }
      const button = el("sync-btn");
      if (button) {
        button.disabled = false;
        button.classList.remove("opacity-60", "cursor-not-allowed");
        button.ariaBusy = "true";
        button.title = "読込み中です。重ねて押しても通信は増えません。";
        button.innerHTML = '<i class="fa-solid fa-rotate fa-spin"></i> 更新中';
      }
      el("sync-cancel-btn")?.classList.remove("hidden");
      setReadingStatus(params.userId ? "履歴を更新中・回答入力可" : "問題を更新中・回答入力可");
      if (!quiet) showMessage("問題と過去の取り組みを読み込んでいます。", "working");
      request.promise = (async () => {
        try {
          if (!GAS_URL || GAS_URL.includes("PASTE_DEPLOYED")) throw new Error("GAS_URLが未設定です。");
          const data = await fetchJsonDirect(params, request.controller, null, options.manualRead === true || options.automaticRetry === true);
          const activeUserId = isProfileReady() ? userId() : "";
          if (request.controller.signal.aborted || syncRequest !== request || activeUserId !== requestOwner || writingReadScope() !== scope || request.feedbackRevision !== feedbackRevision) return false;
          if (!Array.isArray(data.problems) || (params.userId && !Array.isArray(data.myHistory))) {
            throw new Error("問題または履歴の応答が不完全です。取得済みデータは更新していません。");
          }
          if (params.userId && identityPayload(params.userId).identityVersion) {
            if (!data.identity || data.identity.userId !== params.userId || data.identity.studentCode !== params.userId ||
                !Array.isArray(data.identity.legacyUserIds) || !Array.isArray(data.pendingSubmissions)) {
              throw new Error("固定IDの同期応答を確認できません。履歴と旧下書きは取り込んでいません。");
            }
          }
          publicProblems(data.problems);
          data.problems = data.problems.filter(p => scope === "all" || problemAppliesToGrade(p.grade, scope));
          if (data.config && (typeof data.config !== "object" || Array.isArray(data.config))) throw new Error("設定の応答が不完全です。");
          saveProblemCache(data.problems, cacheKey);
          if (params.userId || !requestOwner) stopReadRetry();
          if (!params.userId) {
            const known = new Map((requestOwner && syncedUserId === requestOwner ? writingProblems : []).map(p => [p.problemId, p]));
            writingProblems = publicProblems(data.problems).map(p => {
              const old = known.get(p.problemId);
              if (!old || old.personalStateUnknown) return p;
              for (const key of ["attemptCount", "attemptsRemaining", "maxAttempts", "attemptsUnlimited", "bestEvaluation", "bestEvaluationDate"]) p[key] = old[key];
              p.personalStateUnknown = false;
              return p;
            });
            writingConfig = { ...writingConfig, ...(data.config || {}) };
            renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId, preserveMissing: true });
            setReadingStatus("問題の更新完了");
            return true;
          }
          syncedIdentity = params.userId && data.identity ? {
            userId: params.userId,
            legacyUserIds: data.identity.legacyUserIds.filter(uid => typeof uid === "string" && uid && uid !== params.userId)
          } : null;
          serverPendingSubmissions = params.userId && Array.isArray(data.pendingSubmissions) ? data.pendingSubmissions.filter(item =>
            item && typeof item.submissionId === "string" && typeof item.problemId === "string") : [];
          writingProblems = data.problems.map(problem => ({ ...problem, personalStateUnknown: false }));
          writingConfig = { ...writingConfig, ...(data.config || {}) };
          usage = data.usage || {};
          writingHistory = Array.isArray(data.myHistory) ? data.myHistory : [];
          syncedUserId = params.userId || "";
          historyVisibleCount = 5;
          renderLimits();
          renderHistoryControls();
          renderProblems({ preserveProblemId: selectedProblem ? selectedProblem.problemId : options.background ? "" : preserveProblemId, preserveMissing: true });
          renderWritingHistory();
          updateLegacyDraftCandidates();
          updateRecoveryButton();
          setReadingStatus("問題・履歴の更新完了");
          if (!quiet) showMessage(params.userId ? "問題と過去の取り組みを読み込みました。" : "問題を読み込みました。", "ok");
          return true;
        } catch (err) {
          const activeUserId = isProfileReady() ? userId() : "";
          if (syncRequest !== request || activeUserId !== requestOwner || writingReadScope() !== scope || request.feedbackRevision !== feedbackRevision) return false;
          request.failed = true;
          if (!selectedProblem && !writingProblems.length) restoreProblemCache();
          if (!request.controller.signal.aborted || err.readTimedOut) scheduleReadRetry();
          if (selectedProblem || writingProblems.length) {
            setReadingStatus("同期は未完了です。表示中の問題にはそのまま解答できます。");
            if (!quiet) showMessage("問題の選択と回答の入力は続けられます。履歴は「更新」で再確認できます。", "info");
          } else if (params.userId && !options.manualRead && !options.automaticRetry && !request.controller.signal.aborted) {
            return syncWriting({ questionsOnly: true, problemGradeScope: scope });
          } else {
            setReadingStatus("問題を読み込めませんでした。「更新」で再試行してください。");
          }
          return false;
        } finally {
          if (syncRequest === request) {
            if ((isProfileReady() ? userId() : "") !== requestOwner || writingReadScope() !== scope || request.feedbackRevision !== feedbackRevision) {
              request.failed = true;
              setReadingStatus("表示対象が変わったため更新は未反映");
            }
            syncRequest = null;
            syncSubmitting = false;
            if (button) {
              button.disabled = false;
              button.classList.remove("opacity-60", "cursor-not-allowed");
              button.ariaBusy = "false";
              button.title = request.failed ? "更新は未完了です。押すと再更新します。" : "問題と履歴を更新";
              button.innerHTML = request.failed
                ? '<i class="fa-solid fa-triangle-exclamation text-amber-200"></i> 更新'
                : '<i class="fa-solid fa-rotate"></i> 更新';
            }
            el("sync-cancel-btn")?.classList.add("hidden");
            updateFeedbackButtonState();
            if (typeof schedulePendingRecovery === "function") schedulePendingRecovery();
          }
        }
      })();
      return request.promise;
    }

    async function requestFeedback() {
      if (feedbackSubmitting || Date.now() < feedbackButtonLockedUntil) {
        showMessage("現在確認中です。結果が表示されるまでお待ちください。", "working");
        return;
      }
      if (!selectedProblem) return showMessage("記述問題を選んでください。", "error");
      if (!isProfileReady()) return showMessage("中学/高校・学年・クラス・番号を保存してください。中2以外は名前も必要です。", "error");
      if (syncedUserId !== userId()) return showMessage("過去の取り組みと提出回数を確認中です。同期完了後に送信してください。", "working");
      if (selectedProblem.personalStateUnknown) return showMessage("この問題の提出回数は未取得です。「更新」で確認してください。回答は保持しています。", "info");
      let pendingFeedback;
      try { pendingFeedback = readPendingFeedback(); } catch (err) {
        return showMessage("提出情報を保存・確認できません。ブラウザの保存設定を確認してください。送信はしていません。", "error");
      }
      if (pendingFeedback) {
        updateRecoveryButton();
        return recoverFeedback({ checkOnly: true });
      }
      const submissionProblem = { ...selectedProblem };
      const submittedUserId = userId();
      const submittedHistoryRevision = Number(globalThis.writingHistoryReadRevision || 0);
      const submittedProblemId = submissionProblem.problemId;
      const attemptsUnlimited = submissionProblem.attemptsUnlimited || Number(submissionProblem.maxAttempts || 0) === 0;
      if (!attemptsUnlimited && Number(submissionProblem.attemptsRemaining || 0) <= 0) return showMessage(feedbackAttemptLimitMessage(), "error");
      const answer = el("answer").value;
      if (!answer.trim()) return showMessage("回答が空欄です。", "error");
      if (answer.length > submissionProblem.maxChars) return showMessage(`回答が上限の${submissionProblem.maxChars}字を超えています。`, "error");
      if (!writingConfig.writingAiEnabled) return showMessage("現在、記述AIフィードバックはOFFです。", "error");
      if (isUnchangedSinceLastFeedback(submittedProblemId, answer)) {
        showMessage("前回のフィードバック後、回答が変更されていません。直してからもう一度送信してください。", "info");
        return;
      }
      const duplicateSignature = feedbackDuplicateSignature(answer);
      if (isDuplicateFeedbackSubmission(duplicateSignature)) {
        showMessage("現在確認中です。同じ回答の連続送信は少し待ってから行ってください。", "info");
        return;
      }

      feedbackSubmitting = true;
      feedbackRevision++;
      rememberFeedbackSubmission(duplicateSignature);
      feedbackActivityLabel = "フィードバックを待っています";
      lockFeedbackButton(6000);
      showMessage("現在確認中です。フィードバックを作成しています...", "working");
      try {
        const data = await submitFeedbackOnce({
          action: "gradeWriting",
          id: SPREADSHEET_ID,
          userId: submittedUserId,
          userName: normalizeUserName(el("user-name").value),
          userClass: el("user-class").value.trim(),
          userNumber: el("user-number").value.trim(),
          schoolStage: el("user-stage").value,
          schoolGrade: el("user-grade").value,
          schoolCode: userSchoolCode(),
          ...themePayload(),
          problemId: submittedProblemId,
          feedbackLevel: feedbackLevel(),
          pasteDetected: currentPasteStatus().detected ? "TRUE" : "FALSE",
          longPasteDetected: currentPasteStatus().longPaste ? "TRUE" : "FALSE",
          pasteCharCount: String(currentPasteStatus().charCount || 0),
          ownWordsConfirmed: currentPasteStatus().confirmed ? "TRUE" : "FALSE",
          answer
        });
        if (!isProfileReady() || userId() !== submittedUserId) return;
        if (data.submissionStatus==="pending") return showMessage(data.message,"info");
        const feedback = data.feedback || {};
        if (selectedProblem && selectedProblem.problemId === submittedProblemId) {
          renderFeedback(feedback);
          renderPeerExamples(isImpressionTask(activeAssignmentType(feedback)) ? [] : (data.peerExamples || []));
        }
        showMessage("フィードバックを記録しました。", "ok");
        rememberSuccessfulFeedback(submittedProblemId, answer);
        if (!applySavedWritingHistory(data, submittedUserId, submittedProblemId, submittedHistoryRevision)) {
          void syncWritingHistory({ afterFeedback: true, submissionId: data.submissionId, problemId: submittedProblemId });
        }
      } catch (err) {
        if (isProfileReady() && userId() === submittedUserId) {
          if (err.feedback && selectedProblem && selectedProblem.problemId === submittedProblemId) renderFeedback(err.feedback);
          if (/ロックのタイムアウト|Lock timeout/i.test(err.message)) showMessage("サーバーが混み合っています。回答は再送せず、提出結果を確認します。", "info");
          else showMessage(err.message, "error");
        }
      } finally {
        feedbackSubmitting = false;
        updateFeedbackButtonState();
        updateRecoveryButton();
        if (typeof schedulePendingRecovery === "function") schedulePendingRecovery();
      }
    }

    function pendingFeedbackKey() {
      return `r8writing-pending-v2:${SPREADSHEET_ID}:${userId()}`;
    }

    function ownedLegacyUserIds() {
      if (!isProfileReady()) return [];
      if (userSchoolCode() !== "M2" || teacher34UserId()) return [userId()];
      return syncedIdentity && syncedIdentity.userId === userId() ? syncedIdentity.legacyUserIds : [];
    }

    function readPendingFeedback() {
      if (!isProfileReady()) return null;
      const keys = [pendingFeedbackKey(), ...ownedLegacyUserIds().map(uid => `r8writing-pending:${SPREADSHEET_ID}:${uid}`)];
      for (const key of keys) {
        let held = null;
        try {
          const memory = typeof rememberPendingEvaluation === "function" && rememberPendingEvaluation.copies;
          const heldRaw = writingEdge.sessionStorage.getItem(key + ":held-evaluation") || (typeof writingEdge.localStorage !== "undefined" ? writingEdge.localStorage.getItem(key + ":held-evaluation") : null);
          if (heldRaw) held = JSON.parse(heldRaw);
          if (memory && memory[key + ":held-evaluation"]) held = memory[key + ":held-evaluation"];
        } catch (err) { /* Keep the original pending request authoritative. */ }
        const raw = writingEdge.sessionStorage.getItem(key) || (key===pendingFeedbackKey() && writingEdge.restore()) || (held && held.original ? JSON.stringify(held.original) : null);
        if (!raw) continue;
        const pending = JSON.parse(raw);
        if (!pending || typeof pending.submissionId !== "string" || !pending.submissionId ||
            typeof pending.problemId !== "string" || !pending.problemId) throw new Error("Invalid pending submission");
        const owner = key === pendingFeedbackKey() ? userId() : key.slice(`r8writing-pending:${SPREADSHEET_ID}:`.length);
        if (pending.userId !== owner) continue;
        if (!writingEdge.sessionStorage.getItem(`${key}:resolved:${pending.submissionId}`)) return { ...pending, _storageKey: key,
          _saveCopy: held && held.original && held.original.userId === owner && held.original.problemId === pending.problemId && held.original.submissionId === pending.submissionId ? held : null };
      }
      for (const pending of serverPendingSubmissions) {
        if (["expired", "failed", "rejected", "superseded"].includes(pending.submissionStatus)) continue;
        const key = `${pendingFeedbackKey()}:server:${pending.submissionId}`;
        if (!writingEdge.sessionStorage.getItem(`${key}:resolved:${pending.submissionId}`)) {
          return { ...pending, userId: userId(), _storageKey: key };
        }
      }
      return null;
    }

    function archivePendingFeedback(pending, status) {
      if (pending.userId===userId() && ["completed","rejected"].includes(status)) writingEdge.clear(pending.submissionId);
      const key = pending._storageKey || pendingFeedbackKey();
      const archiveKey = `${key}:resolved:${pending.submissionId}`;
      const raw = JSON.stringify({ original: pending, submissionStatus: status, archivedAt: Date.now() });
      writingEdge.sessionStorage.setItem(archiveKey, raw);
      if (writingEdge.sessionStorage.getItem(archiveKey) !== raw) throw new Error("提出情報の控えを保存できません。元の提出情報は残しています。");
      // Legacy requests are never removed. New requests are removed only after verified archival.
      const heldKey = key + ":held-evaluation";
      if (typeof rememberPendingEvaluation === "function" && rememberPendingEvaluation.copies) delete rememberPendingEvaluation.copies[heldKey];
      for (const storage of [writingEdge.sessionStorage, ...(typeof writingEdge.localStorage !== "undefined" ? [writingEdge.localStorage] : [])]) {
        try {
          const held = storage.getItem(heldKey);
          const copy = held && JSON.parse(held);
          if (!copy || !copy.original || copy.original.userId !== pending.userId || copy.original.submissionId !== pending.submissionId) continue;
          const savedKey = heldKey + ":resolved:" + pending.submissionId;
          if (storage.getItem(savedKey) && storage.getItem(savedKey) !== held) continue;
          storage.setItem(savedKey, held);
          if (storage.getItem(savedKey) === held) storage.removeItem(heldKey);
        } catch (err) { /* Keep the held copy if archival is unavailable. */ }
      }
      if (key.startsWith(`r8writing-pending-v2:${SPREADSHEET_ID}:`) && !key.includes(":server:")) {
        const current = writingEdge.sessionStorage.getItem(key);
        if (current && JSON.parse(current).submissionId === pending.submissionId) writingEdge.sessionStorage.removeItem(key);
      }
      if (key.startsWith(`r8writing-pending-v2:${SPREADSHEET_ID}:${userId()}:`) || key === pendingFeedbackKey() ||
          (syncedIdentity && syncedIdentity.userId === userId() && syncedIdentity.legacyUserIds.includes(pending.userId))) {
        serverPendingSubmissions = serverPendingSubmissions.filter(item => item.submissionId !== pending.submissionId);
      }
    }

    function updateRecoveryButton() {
      const button = el("recover-feedback-btn");
      if (!button) return;
      let pending = null;
      try { pending = readPendingFeedback(); } catch (err) { pending = {}; }
      button.classList.toggle("hidden", !pending);
      const checking = feedbackSubmitting || !!(pending && fetchJsonDirect.pendingStatusReads?.has(
        JSON.stringify([userId(), pending.problemId, pending.submissionId])));
      button.disabled = checking;
      const saving = pending && ((pending._saveCopy && pending._saveCopy.saveRetryAllowed) ||
        (pending.submissionStatus === "save_pending" && pending.saveRetryAllowed && !pending.needsClientCopy));
      button.ariaBusy = String(checking);
      button.innerHTML = checking ? '<i class="fa-solid fa-spinner fa-spin"></i> 提出状況を確認中'
        : saving ? '<i class="fa-solid fa-floppy-disk"></i> 保存だけを再試行'
        : pending && pendingRetryKey === userId() + ":" + pending.submissionId
        ? '<i class="fa-solid fa-rotate"></i> 同じ提出を再送'
        : '<i class="fa-solid fa-rotate"></i> 未確認の提出結果を確認';
      updateRecoveryAnswerArchive();
    }

    function recoveryAnswerArchive() {
      if (!isProfileReady()) return null;
      const owners = [userId(), ...ownedLegacyUserIds()];
      const bases = [pendingFeedbackKey(), ...owners.map(uid => `r8writing-pending:${SPREADSHEET_ID}:${uid}`)];
      let latest = null;
      for (let i = 0; i < writingEdge.sessionStorage.length; i++) {
        const key = writingEdge.sessionStorage.key(i);
        if (!key || !key.includes(":resolved:") || !bases.some(base => key.startsWith(base + ":"))) continue;
        const item = JSON.parse(writingEdge.sessionStorage.getItem(key));
        const original = item && item.original;
        if (!original || !owners.includes(original.userId) || typeof original.answer !== "string" ||
            !["failed", "expired", "rejected", "superseded"].includes(item.submissionStatus) ||
            (selectedProblem && original.problemId !== selectedProblem.problemId)) continue;
        if (!latest || Number(item.archivedAt) > Number(latest.archivedAt)) latest = item;
      }
      return latest;
    }

    function updateRecoveryAnswerArchive() {
      const box = el("recovery-answer-box");
      if (!box) return;
      try {
        const item = recoveryAnswerArchive();
        box.classList.toggle("hidden", !item);
        if (item) {
          el("recovery-answer-title").textContent = "送信時の回答の控え（" + item.original.problemId + "）";
          el("recovery-answer-copy").value = item.original.answer;
        }
      } catch (err) { box.classList.add("hidden"); }
    }

    function restoreRecoveryAnswer() {
      try {
        const item = recoveryAnswerArchive();
        if (!item || !selectedProblem || selectedProblem.problemId !== item.original.problemId) return showMessage("控えの問題を選んでください。今の回答は変更していません。", "error");
        const answer = el("answer");
        if (answer.value && answer.value !== item.original.answer) return showMessage("現在の回答は上書きしていません。送信時の回答は控え欄で確認できます。", "error");
        answer.value = item.original.answer;
        handleAnswerInput();
        showMessage("送信時の回答を戻しました。確認・修正して提出できます。", "ok");
      } catch (err) { showMessage("回答の控えを確認できません。今の回答は変更していません。", "error"); }
    }

    function rememberPendingEvaluation(pending, data) {
      const key = (pending._storageKey || pendingFeedbackKey()) + ":held-evaluation";
      const original = { ...pending };
      delete original._saveCopy;
      const prior = pending._saveCopy || {};
      const copy = { original, saveRetryAllowed: !data.needsClientCopy || !!(data.recoveryEnvelope || prior.recoveryEnvelope),
        feedback: data.feedback || prior.feedback, recoveryEnvelope: data.recoveryEnvelope || prior.recoveryEnvelope || "" };
      const raw = JSON.stringify(copy);
      if (!rememberPendingEvaluation.copies) rememberPendingEvaluation.copies = Object.create(null);
      rememberPendingEvaluation.copies[key] = copy;
      let stored = false;
      for (const storage of [writingEdge.sessionStorage, ...(typeof writingEdge.localStorage !== "undefined" ? [writingEdge.localStorage] : [])]) {
        try {
          const before = JSON.parse(storage.getItem(key) || "null");
          if (before && before.original && before.original.submissionId !== pending.submissionId) continue;
          storage.setItem(key, raw);
          if (storage.getItem(key) === raw) stored = true;
        } catch (err) { /* The other store or server backup can still retain the result. */ }
      }
      updateRecoveryButton();
      if (!stored) throw new Error("評価の端末控えを保存できません。ページを閉じずに保存を再試行してください。");
    }

    async function submitFeedbackOnce(params) {
      if (readPendingFeedback()) throw new Error("結果未確認の提出があります。新しい回答は送信していません。");
      const submissionId = typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-")}`;
      const { token, ...request } = params;
      const pending = { ...request, ...identityPayload(params.userId), submissionId, deliveryStartedAt: Date.now() };
      const key = pendingFeedbackKey();
      const raw = JSON.stringify(pending);
      writingEdge.sessionStorage.setItem(key, raw);
      if (writingEdge.sessionStorage.getItem(key) !== raw) throw new Error("提出情報を保存できません。送信していません。");
      updateRecoveryButton();
      const delayNotice = window.setTimeout(() => {
        if (isProfileReady() && pendingFeedbackKey() === key) showMessage("提出から60秒経過しました。処理に時間がかかっています。回答は再送せず、そのままお待ちください。", "working");
      }, 60000);
      try {
        const data = await fetchJson(pending); if(!data.success && data.submissionStatus==="pending" && data.submissionId===submissionId) return data;
        if (!data.success) {
          const error = new Error(data.message || "提出は現在確認中です。しばらく待ってから「未確認の提出結果を確認」を押してください。");
          error.submissionStatus = data.submissionStatus;
          if (data.submissionStatus === "save_pending") {
            error.feedback = data.feedback;
            try { rememberPendingEvaluation({ ...pending, _storageKey: key }, data); }
            catch (copyError) { error.message += " " + copyError.message; }
          }
          throw error;
        }
        if (data.savedHistory && data.submissionId !== submissionId) throw new Error("提出IDの応答を照合できません。元の提出情報は保持しています。");
        archivePendingFeedback({ ...pending, _storageKey: key }, "completed");
        return data;
      } catch (err) {
        if (["rejected", "failed", "expired", "superseded"].includes(err.submissionStatus)) {
          archivePendingFeedback({ ...pending, _storageKey: key }, err.submissionStatus);
        } else if (err.submissionStatus !== "save_pending") err.message += " 回答は再送していません。「未確認の提出結果を確認」で結果を確認してください。";
        throw err;
      } finally {
        window.clearTimeout(delayNotice);
      }
    }

    function schedulePendingRecovery(delayFirst = false) {
      if (schedulePendingRecovery.timer || feedbackSubmitting || !isProfileReady()) return;
      let pending;
      try { pending = readPendingFeedback(); } catch (err) { return; }
      if (!pending) return;
      if (syncedUserId !== userId() && (pending._storageKey !== pendingFeedbackKey() || pending.userId !== userId())) return;
      if (fetchJsonDirect.pendingStatusReads && fetchJsonDirect.pendingStatusReads.has(
          JSON.stringify([userId(), pending.problemId, pending.submissionId]))) return;
      const key = userId() + ":" + pending.submissionId;
      if (pendingRetryKey === key || pending._saveCopy?.saveRetryAllowed || pending.saveRetryAllowed) return;
      if (schedulePendingRecovery.key !== key) {
        schedulePendingRecovery.key = key;
        schedulePendingRecovery.attempts = 0;
      }
      if (schedulePendingRecovery.attempts >= 5) return;
      schedulePendingRecovery.timer = window.setTimeout(() => {
        schedulePendingRecovery.timer = null;
        let current;
        try { current = readPendingFeedback(); } catch (err) { return; }
        if (!isProfileReady() || userId() + ":" + (current || {}).submissionId !== key || feedbackSubmitting ||
            pendingRetryKey === key || current?._saveCopy?.saveRetryAllowed || current?.saveRetryAllowed) return;
        schedulePendingRecovery.attempts++;
        void recoverFeedback({ checkOnly: true, automatic: true });
      }, delayFirst || schedulePendingRecovery.attempts ? 120000 : 0);
    }

    async function recoverFeedback(options = {}) {
      if (feedbackSubmitting) return showMessage("提出結果を確認中です。回答は保持しています。", "working");
      if (!isProfileReady()) return showMessage("登録情報が編集中のため確認できません。組・番号を保存してから、もう一度確認してください。回答と未確認の提出は保持しています。", "error");
      let pending;
      try { pending = readPendingFeedback(); } catch (err) { return showMessage("提出情報を読み出せません。先生に確認してください。", "error"); }
      if (!pending) {
        updateRecoveryButton();
        return showMessage("未確認の提出はありません。回答欄の内容を確認して送信できます。", "ok");
      }
      const recoveringUserId = userId();
      if (fetchJsonDirect.pendingStatusReads?.has(JSON.stringify([recoveringUserId, pending.problemId, pending.submissionId]))) return;
      const recoveringHistoryRevision = Number(globalThis.writingHistoryReadRevision || 0);
      const recoveryContextMatches = () => isProfileReady() && userId() === recoveringUserId;
      feedbackActivityLabel = "提出結果を確認しています";
      feedbackSubmitting = true;
      feedbackRevision++;
      try {
        updateFeedbackButtonState();
        updateRecoveryButton();
        const retryKey = recoveringUserId + ":" + pending.submissionId;
        const copy = pending._saveCopy;
        // The main submit button may check status, but never implicitly retry grading or saving.
        const checkOnly = options.checkOnly === true;
        const saveOnly = !checkOnly && !!(copy && copy.saveRetryAllowed || pending.submissionStatus === "save_pending" && pending.saveRetryAllowed && !pending.needsClientCopy);
        const retrySameId = !checkOnly && !saveOnly && pendingRetryKey === retryKey && typeof pending.answer === "string";
        showMessage(saveOnly ? "評価の保存だけを再試行しています。再採点はしません。" : retrySameId ? "同じ提出IDで再送しています。" : "提出結果を確認しています。回答は再送しません。", "working");
        pendingRetryKey = "";
        const applyResult = data => {
          if (!data.success) {
            if (options.automatic && !["pending", "unknown"].includes(data.submissionStatus)) schedulePendingRecovery.attempts = 5;
            if (data.submissionStatus === "save_pending") {
              rememberPendingEvaluation(pending, data);
              if (recoveryContextMatches() && data.feedback && selectedProblem && selectedProblem.problemId === pending.problemId) renderFeedback(data.feedback);
            }
            if (data.submissionStatus === "not_received" && data.sameIdRetryAllowed && typeof pending.answer === "string") pendingRetryKey = retryKey;
            if (["rejected", "failed", "expired", "superseded"].includes(data.submissionStatus)) archivePendingFeedback(pending, data.submissionStatus);
            if (data.submissionStatus === "expired" && recoveryContextMatches()) {
              showMessage("前の提出が未完了で終了したことを確認しました。回答は保持しています。内容を確認して「フィードバックを見る」から送信できます。", "info");
              return;
            }
        if (recoveryContextMatches()) {
          if (options.automatic && ["unknown", "pending"].includes(data.submissionStatus) && schedulePendingRecovery.attempts < 5) showMessage("提出結果を待っています。回答は再送せず、約2分後にもう一度確認します。", "info");
          else showMessage(data.message || "提出結果を確認できません。元の提出情報は保持しています。", "info");
        }
            return;
          }
          if (data.savedHistory && data.submissionId !== pending.submissionId) throw new Error("提出IDの応答を照合できません。元の提出情報は保持しています。");
          archivePendingFeedback(pending, "completed");
          if (!recoveryContextMatches()) return;
          if (typeof pending.answer === "string") rememberSuccessfulFeedback(pending.problemId, pending.answer);
          if (selectedProblem && selectedProblem.problemId === pending.problemId) {
            renderFeedback(data.feedback || {});
            renderPeerExamples([]);
          }
          if (recoveryContextMatches()) showMessage("提出済みのフィードバックを確認しました。", "ok");
          if (!applySavedWritingHistory(data, recoveringUserId, pending.problemId, recoveringHistoryRevision)) {
            void syncWritingHistory({ afterFeedback: true, submissionId: pending.submissionId, problemId: pending.problemId });
          }
        };
        const finishRead = async data => {
          const age = Date.now() - pending.deliveryStartedAt;
          if (!saveOnly && !retrySameId && !data.success && data.submissionStatus === "not_received" &&
              data.sameIdRetryAllowed === true && data.submissionId === pending.submissionId &&
              pending.identityVersion === "code102-v2" && pending.userId === recoveringUserId &&
              pending._storageKey === pendingFeedbackKey() && recoveryContextMatches() &&
              age >= 0 && age < 86400000 && typeof pending.answer === "string") {
            const current = readPendingFeedback();
            const once = pending._storageKey + ":delivery:" + pending.submissionId;
            if (current?.submissionId === pending.submissionId && current.problemId === pending.problemId &&
                current.answer === pending.answer && !writingEdge.sessionStorage.getItem(once)) {
              writingEdge.sessionStorage.setItem(once, "1");
              if (writingEdge.sessionStorage.getItem(once) !== "1") throw new Error("提出情報を確認できません。");
              showMessage("未受付を確認しました。同じ提出IDで元の回答を届けています。", "working");
              data = await fetchJsonDirect({ ...originalRequest, action: "gradeWriting", id: SPREADSHEET_ID, userId: recoveringUserId });
              if (data.submissionId !== pending.submissionId) throw new Error("提出IDの応答を照合できません。");
            }
          }
          applyResult(data);
        };
        const acceptLateResult = async (data, error) => {
          if (!recoveryContextMatches()) return;
          let current;
          try { current = readPendingFeedback(); } catch (err) { return; }
          if (!current || current.submissionId !== pending.submissionId || current.problemId !== pending.problemId) return;
          try {
            if (error) throw error;
            if (!data || data.submissionId !== pending.submissionId) throw new Error("提出IDの応答を照合できません。元の提出情報は保持しています。");
            await finishRead(data);
          } catch (err) {
            if (["failed", "expired", "rejected", "superseded"].includes(err.submissionStatus)) {
              try { archivePendingFeedback(pending, err.submissionStatus); } catch (ignored) {}
            }
            showMessage("提出結果はまだ確認できていません。回答は再送していません。", "info");
          } finally {
            updateFeedbackButtonState();
            updateRecoveryButton();
          }
        };
        const { _storageKey, _saveCopy, ...originalRequest } = pending;
        const data = await fetchJsonDirect(saveOnly ? {
          action: "retrySubmissionSave", id: SPREADSHEET_ID, userId: recoveringUserId, ...identityPayload(recoveringUserId),
          problemId: pending.problemId, submissionId: pending.submissionId,
          ...(copy && copy.recoveryEnvelope ? { recoveryEnvelope: copy.recoveryEnvelope } : {})
        } : retrySameId ? {
          ...originalRequest, action: "gradeWriting", id: SPREADSHEET_ID, userId: recoveringUserId,
          userName: normalizeUserName(el("user-name").value), userClass: el("user-class").value.trim(),
          userNumber: el("user-number").value.trim(), schoolStage: el("user-stage").value,
          schoolGrade: el("user-grade").value, schoolCode: userSchoolCode(), ...identityPayload(recoveringUserId)
        } : {
          action: "submissionStatus", id: SPREADSHEET_ID, userId: recoveringUserId,
          ...identityPayload(recoveringUserId), problemId: pending.problemId, submissionId: pending.submissionId,
        }, undefined, saveOnly || retrySameId ? null : acceptLateResult);
        await finishRead(data);
      } catch (err) {
        if (["rejected", "failed", "expired", "superseded"].includes(err.submissionStatus)) {
          try { archivePendingFeedback(pending, err.submissionStatus); }
          catch (archiveError) { err.message += ` ${archiveError.message}`; }
        }
        if (recoveryContextMatches()) {
          if (fetchJsonDirect.pendingStatusReads?.has(JSON.stringify([recoveringUserId, pending.problemId, pending.submissionId]))) showMessage("結果を待っています。回答の再送や確認ボタンの操作は不要です。", "info");
          else if (/ロックのタイムアウト|Lock timeout/i.test(err.message)) showMessage("サーバーが混み合っています。回答は再送していません。提出結果はまだ確認できていません。", "info");
          else showMessage(err.message + " 回答は保持しています。", "error");
        }
      } finally {
        feedbackSubmitting = false;
        updateFeedbackButtonState();
        updateRecoveryButton();
        if (typeof schedulePendingRecovery === "function" && recoveryContextMatches()) schedulePendingRecovery(!options.automatic);
      }
    }

    function isBlankFeedbackField(value) {
      const text = String(value || "").trim();
      return !text || text === "--" || text === "コメントはありません。";
    }

    function weakCriteriaLabels(criteria) {
      const list = Array.isArray(criteria) ? criteria : [];
      return list
        .filter((item) => item && ["×", "△"].includes(String(item.status || "").trim()))
        .map((item) => String(item.label || "").trim())
        .filter(Boolean)
        .slice(0, 2);
    }

    function completeFeedbackForDisplay(feedback = {}) {
      const filled = { ...feedback };
      if (isImpressionTask(activeAssignmentType(filled))) return filled;
      const evaluation = normalizeEvaluationLabel(filled.evaluation);
      const weakLabels = weakCriteriaLabels(filled.criteria);
      const weakText = weakLabels.length ? `「${weakLabels.join("」「")}」` : "問題で聞かれている内容";
      if (isBlankFeedbackField(filled.overall)) {
        filled.overall = evaluation === "F" || evaluation === "C"
          ? "問題で求められている内容がまだ十分に説明できていません。まず、必要な要素を一つずつ整理しましょう。"
          : "要点の一部は見えますが、説明をもう少し具体的につなげるとよいです。";
      }
      if (isBlankFeedbackField(filled.good)) {
        filled.good = "短くても回答を書き始めています。ここから、問題で求められている用語や関係を足していきましょう。";
      }
      if (isBlankFeedbackField(filled.improve)) {
        filled.improve = `${weakText}を中心に、具体的な内容や関係を本文に入れるとよいです。`;
      }
      if (isBlankFeedbackField(filled.next)) {
        filled.next = "問題文を小さく分け、聞かれていることを一つずつ短い文で説明してからつなげましょう。";
      }
      return filled;
    }

    function renderFeedback(feedback) {
      const initial = !!(feedback && feedback.initial);
      feedback = initial ? (feedback || {}) : completeFeedbackForDisplay(feedback || {});
      el("feedback-panel").classList.remove("hidden");
      el("feedback-details").classList.toggle("hidden", initial);
      const assignmentType = activeAssignmentType(feedback);
      const impression = isImpressionTask(assignmentType);
      const evaluation = normalizeEvaluationLabel(feedback.evaluation);
      const stars = evaluationStars(evaluation);
      el("evaluation").classList.toggle("hidden", impression);
      el("evaluation").innerHTML = `<div class="eval-letter">${escapeHtml(evaluation)}</div>${stars ? `<div class="eval-stars">${escapeHtml(stars)}</div>` : ""}`;
      setTexText("overall", feedback.overall || "コメントはありません。");
      setTexText("good", feedback.good || "--");
      setTexText("improve", feedback.improve || "--");
      setTexText("next", feedback.next || "--");
      renderCriteria(impression ? [] : (feedback.criteria || []));
      setTexText("key-point", feedback.keyPoint || "");
      el("key-point-box").classList.toggle("hidden", !feedback.keyPoint);
      const hasExamples = !impression && !!(feedback.revisedAnswer || feedback.modelAnswer);
      setTexText("revised-answer", feedback.revisedAnswer || "--");
      setTexText("model-answer", feedback.modelAnswer || "--");
      el("example-controls").classList.toggle("hidden", !hasExamples);
      el("answer-examples").classList.add("hidden");
      el("toggle-examples-btn").innerHTML = `<i class="fa-solid fa-eye"></i> 解答例を見る`;
      const notes = [];
      if (feedback.scienceNote) notes.push(`<div><b class="text-cyan-200">理科の補足:</b> <span class="tex-content">${textToHtml(feedback.scienceNote)}</span></div>`);
      el("extra-notes").innerHTML = notes.join("");
      renderTexIn(el("extra-notes"));
      const rememberItems = String(feedback.remember || "")
        .split(/[\/／\n]/)
        .map((item) => item.replace(/^・/, "").trim())
        .filter(Boolean)
        .slice(0, 3);
      el("remember-box").classList.toggle("hidden", rememberItems.length === 0);
      el("remember-list").innerHTML = rememberItems.map((item) => `<span class="tex-content rounded-full bg-white/10 border border-white/10 px-3 py-2 text-xs font-bold text-slate-100">${textToHtml(item)}</span>`).join("");
      renderTexIn(el("remember-list"));
    }

    function criterionClass(status) {
      if (status === "○") return "criterion-ok";
      if (status === "△") return "criterion-mid";
      return "criterion-ng";
    }

    function criteriaMarkup(criteria) {
      const list = Array.isArray(criteria) ? criteria.filter((item) => item && item.label && item.status && item.comment).slice(0, 5) : [];
      return list.map((item) => `
        <div class="flex gap-3 rounded-2xl border border-white/10 bg-slate-950/35 p-3">
          <div class="criterion-mark ${criterionClass(item.status)}">${escapeHtml(item.status)}</div>
          <div class="min-w-0">
            <div class="text-xs font-black text-slate-100">${escapeHtml(item.label)}</div>
            <div class="tex-content mt-1 text-sm leading-relaxed text-slate-300">${textToHtml(item.comment)}</div>
          </div>
        </div>
      `).join("");
    }

    function renderCriteria(criteria) {
      const html = criteriaMarkup(criteria);
      el("criteria-box").classList.toggle("hidden", !html);
      el("criteria-list").innerHTML = html;
      renderTexIn(el("criteria-list"));
    }

    function renderPeerExamples(examples) {
      const list = Array.isArray(examples) ? examples : [];
      const panel = el("peer-example-panel");
      const body = el("peer-examples");
      panel.classList.toggle("hidden", list.length === 0);
      body.classList.add("hidden");
      el("toggle-peer-examples-btn").innerHTML = `<i class="fa-solid fa-users"></i> 他の人の解答例を見る`;
      if (!list.length) {
        body.innerHTML = "";
        return;
      }
      body.innerHTML = list.map((item, index) => `
        <div class="rounded-2xl border border-slate-700/70 bg-slate-950/55 p-4">
          <div class="mb-2 text-[10px] font-black tracking-[0.18em] text-cyan-200 uppercase">Example ${index + 1}</div>
          <p class="tex-content example-copy text-slate-100">${textToHtml(item.answer)}</p>
        </div>
      `).join("");
      renderTexIn(body);
    }

    function historyTimeValue(item) {
      const value = Date.parse(String(item.date || '').replace(/\//g, "-"));
      return Number.isNaN(value) ? 0 : value;
    }

    function filteredWritingHistory() {
      const problemFilter = (el("history-problem-filter") && el("history-problem-filter").value) || "all";
      const sortMode = el("history-sort") ? el("history-sort").value : "newest";
      return (writingHistory || [])
        .filter((item) => problemFilter === "all" || String(item.problemId || "") === problemFilter)
        .sort((a, b) => sortMode === "oldest" ? historyTimeValue(a) - historyTimeValue(b) : historyTimeValue(b) - historyTimeValue(a));
    }

    function renderWritingHistory() {
      const list = el("history-list");
      if (!list) return;
      const filtered = filteredWritingHistory();
      const visible = filtered.slice(0, historyVisibleCount);
      el("history-count").textContent = `${filtered.length} records`;
      el("history-more-btn").classList.toggle("hidden", visible.length >= filtered.length);
      if (!isProfileReady()) {
        list.innerHTML = `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">ユーザー情報を保存すると、自分の履歴を表示できます。</div>`;
        return;
      }
      if (!filtered.length) {
        list.innerHTML = `<div class="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 text-sm text-slate-400">${syncedUserId !== userId() ? "過去の取り組みは未取得です。同期完了をお待ちください。失敗した場合はSYNCで再確認できます。" : "表示できる履歴はまだありません。"}</div>`;
        return;
      }
      list.innerHTML = visible.map((item) => {
        const title = item.prompt || (writingProblems.find((problem) => problem.problemId === item.problemId) || {}).prompt || item.problemId || "問題";
        const meta = [item.date, item.unit, item.grade].filter(Boolean).map(escapeHtml).join(" / ");
        const assignmentType = normalizeAssignmentType(item.assignmentType || ((writingProblems.find((problem) => problem.problemId === item.problemId) || {}).assignmentType));
        const impression = isImpressionTask(assignmentType);
        const displayItem = completeFeedbackForDisplay(item);
        return `
          <details class="rounded-2xl border border-slate-700/70 bg-slate-950/45 p-4">
            <summary class="cursor-pointer list-none">
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-[11px] font-bold text-slate-400">${meta}</div>
                  <div class="tex-content mt-1 text-sm font-black leading-relaxed text-slate-100">${textToHtml(title)}</div>
                </div>
                <div class="shrink-0 flex flex-wrap items-center justify-end gap-2">
                  ${impression ? `<span class="rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs font-black text-slate-200">記録</span>` : `<span class="rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 py-1 text-sm font-black text-cyan-100">${escapeHtml(evaluationDisplay(displayItem.evaluation))}</span>`}
                </div>
              </div>
            </summary>
            <div class="mt-4 grid gap-3">
              <div class="rounded-2xl bg-white/5 border border-white/10 p-3">
                <div class="mb-1 text-[10px] font-black tracking-[0.16em] text-slate-400 uppercase">Your Answer</div>
                <p class="tex-content leading-relaxed text-slate-100">${textToHtml(item.answer || "--")}</p>
              </div>
              <div class="rounded-2xl bg-cyan-400/10 border border-cyan-300/20 p-3">
                <div class="mb-1 text-[10px] font-black tracking-[0.16em] text-cyan-200 uppercase">Feedback</div>
                <p class="tex-content leading-relaxed text-slate-100">${textToHtml(displayItem.overall || "--")}</p>
              </div>
              <div class="grid md:grid-cols-2 gap-3">
                <div class="rounded-2xl bg-emerald-400/10 border border-emerald-300/20 p-3">
                  <div class="mb-1 text-[10px] font-black text-emerald-200">良い点</div>
                  <p class="tex-content leading-relaxed text-slate-100">${textToHtml(displayItem.good || "--")}</p>
                </div>
                <div class="rounded-2xl bg-amber-400/10 border border-amber-300/20 p-3">
                  <div class="mb-1 text-[10px] font-black text-amber-200">直すと良い点</div>
                  <p class="tex-content leading-relaxed text-slate-100">${textToHtml(displayItem.improve || "--")}</p>
                </div>
              </div>
              ${!impression && criteriaMarkup(displayItem.criteria) ? `<div class="rounded-2xl bg-white/5 border border-white/10 p-3"><div class="mb-3 text-[10px] font-black tracking-[0.16em] text-slate-300 uppercase">理解の整理</div><div class="space-y-2">${criteriaMarkup(displayItem.criteria)}</div></div>` : ""}
              ${impression ? "" : `<div class="rounded-2xl bg-violet-400/10 border border-violet-300/20 p-3">
                <div class="mb-1 text-[10px] font-black text-violet-200">模範解答</div>
                <p class="tex-content leading-relaxed text-slate-100 no-copy">${textToHtml(displayItem.modelAnswer || "--")}</p>
              </div>`}
              ${displayItem.keyPoint || displayItem.scienceNote ? `<div class="rounded-2xl bg-rose-400/10 border border-rose-300/20 p-3"><div class="mb-1 text-[10px] font-black text-rose-200">理科の補足</div><p class="tex-content leading-relaxed text-slate-100">${textToHtml(displayItem.keyPoint || displayItem.scienceNote)}</p></div>` : ""}
            </div>
          </details>
        `;
      }).join("");
      renderTexIn(list);
    }

    function escapeHtml(value) {
      return String(value || "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    }

    function textToHtml(value) {
      return escapeHtml(value || "--").replace(/\r?\n/g, "<br>");
    }

    function ensureKatexCss(){} function loadMathRenderer(){return Promise.resolve(false);}
    function renderMathInNode(node) {
      if (!node) return;
      const doc = node.ownerDocument || document;
      ensureKatexCss(doc);
      loadMathRenderer().then((ready) => {
        if (!ready || !window.renderMathInElement) return;
        window.renderMathInElement(node, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "\\[", right: "\\]", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false }
          ],
          ignoredTags: ["script", "noscript", "style", "textarea", "pre", "code", "option"],
          throwOnError: false,
          strict: "ignore",
          trust: false
        });
      });
    }

    function renderTexIn(root) {
      if (!root) return;
      const targets = root.classList && root.classList.contains("tex-content")
        ? [root]
        : Array.from(root.querySelectorAll ? root.querySelectorAll(".tex-content") : []);
      targets.forEach(renderMathInNode);
    }

    function setTexText(id, value) {
      const node = el(id);
      if (!node) return;
      node.innerHTML = textToHtml(value || "--");
      node.classList.add("tex-content");
      renderMathInNode(node);
    }

    el("active-user-display").disabled = true;
    el("save-profile-btn").addEventListener("click", saveProfile);
    el("logout-btn").addEventListener("click", logoutProfile);
    el("sync-btn").addEventListener("click", () => {
      if (refreshWriting.pending || syncRequest || feedbackSubmitting) return;
      void syncWriting({ manualRead: true });
    });
    el("sync-cancel-btn").addEventListener("click", cancelWritingRead);
    el("history-sync-btn").addEventListener("click", () => syncWritingHistory());
    el("history-cancel-btn").addEventListener("click", () => { stopReadRetry(); if (historyReadRequest) historyReadRequest.controller.abort(); });
    el("grade-filter-toggle").addEventListener("click", handleGradeFilterTap);
    ["user-stage", "user-grade"].forEach((id) => {
      el(id).addEventListener("change", () => {
        if (!handleProfileEditChanged()) return;
        libraryGradeOverride = "";
        el("grade-unlock-select").classList.add("hidden");
        gradeTapCount = 0;
        selectedSubjectFilter = "all";
        selectedUnitFilter = "all";
        renderProblems(false);
      });
    });
    ["user-class", "user-number", "user-name"].forEach((id) => {
      el(id).addEventListener("input", handleProfileEditChanged);
    });
    el("problem-search").addEventListener("input", () => {
      selectedSearchQuery = el("problem-search").value || "";
      renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId });
    });
    el("featured-filter").addEventListener("click", () => {
      featuredOnly = !featuredOnly;
      renderProblems({ preserveProblemId: selectedProblem && selectedProblem.problemId });
    });
    el("problem-sort").addEventListener("change", () => renderProblems());
    el("subject-filter").addEventListener("change", () => {
      selectedSubjectFilter = el("subject-filter").value || "all";
      selectedUnitFilter = "all";
      renderProblems(false);
    });
    el("grade-unlock-select").addEventListener("change", () => {
      applyGradeUnlockSelection(el("grade-unlock-select").value);
    });
    el("unit-filter").addEventListener("change", () => {
      selectedUnitFilter = el("unit-filter").value || "all";
      renderProblems(false);
    });
    el("theme-btn").addEventListener("click", (event) => {
      event.stopPropagation();
      toggleThemeMenu();
    });
    document.querySelectorAll("[data-theme]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.stopPropagation();
        applyTheme(btn.dataset.theme);
        toggleThemeMenu(false);
      });
    });
    document.addEventListener("click", (event) => {
      if (!el("theme-picker").contains(event.target)) toggleThemeMenu(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") toggleThemeMenu(false);
    });
    el("feedback-btn").addEventListener("click", requestFeedback);
    el("recover-feedback-btn").addEventListener("click", recoverFeedback);
    el("restore-recovery-answer-btn").addEventListener("click", restoreRecoveryAnswer);
    updateRecoveryButton();
    el("voice-input-btn").addEventListener("click", toggleVoiceInput);
    el("toggle-examples-btn").addEventListener("click", () => {
      const examples = el("answer-examples");
      const willShow = examples.classList.contains("hidden");
      examples.classList.toggle("hidden", !willShow);
      el("toggle-examples-btn").innerHTML = willShow
        ? `<i class="fa-solid fa-eye-slash"></i> 解答例を隠す`
        : `<i class="fa-solid fa-eye"></i> 解答例を見る`;
    });
    el("toggle-peer-examples-btn").addEventListener("click", () => {
      const examples = el("peer-examples");
      const willShow = examples.classList.contains("hidden");
      examples.classList.toggle("hidden", !willShow);
      el("toggle-peer-examples-btn").innerHTML = willShow
        ? `<i class="fa-solid fa-users-slash"></i> 他の人の解答例を隠す`
        : `<i class="fa-solid fa-users"></i> 他の人の解答例を見る`;
    });
    el("feedback-level").addEventListener("change", () => preferenceStorage.setItem("writing_feedback_level", feedbackLevel()));
    el("history-problem-filter").addEventListener("change", () => {
      historyVisibleCount = 5;
      renderWritingHistory();
    });
    el("history-sort").addEventListener("change", () => {
      historyVisibleCount = 5;
      renderWritingHistory();
    });
    el("history-more-btn").addEventListener("click", () => {
      historyVisibleCount += 5;
      renderWritingHistory();
    });
    el("history-browse-btn").addEventListener("click", () => exportStudentHistory("browse"));
    el("history-print-btn").addEventListener("click", () => exportStudentHistory("print"));
    el("admin-entry-btn").addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      adminFooterTapCount += 1;
      window.setTimeout(() => { adminFooterTapCount = 0; }, 1800);
      if (adminFooterTapCount >= 5) {
        adminFooterTapCount = 0;
        openAdminPanel();
      }
    });
    document.querySelectorAll(".admin-tab").forEach((button) => {
      button.addEventListener("click", () => {
        adminActiveTab = button.dataset.adminTab || "class";
        renderAdmin();
      });
    });
    ["admin-grade-filter", "admin-class-filter", "admin-user-filter", "admin-problem-filter"].forEach((id) => {
      el(id).addEventListener("change", () => {
        if (id === "admin-grade-filter" || id === "admin-class-filter") updateAdminFilters();
        renderAdmin();
      });
    });
    el("admin-refresh-btn").addEventListener("click", loadAdminData);
    el("admin-close-btn").addEventListener("click", closeAdminPanel);
    el("clear-btn").addEventListener("click", clearAnswerWithConfirmation);
    el("restore-clear-btn").addEventListener("click", restoreClearedAnswer);
    el("restore-draft-btn").addEventListener("click", restoreAnswerDraft);
    el("save-draft-btn").addEventListener("click", saveAnswerDraftManually);
    window.addEventListener("pagehide", () => saveAnswerDraft());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveAnswerDraft();
    });
    window.addEventListener("beforeunload", (event) => {
      if ([...draftSessions.values()].some((draft) => draft.dirty)) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
    window.addEventListener("storage", (event) => {
      if (activeDraft && (event.key === writingEdge.localStorage.fullKey(activeDraft.key) || event.key === null)) {
        setDraftStatus("別の画面で下書きが変わりました。現在の文章はそのままです", true);
        updateRestoreDraftButton();
      }
    });
    el("answer").addEventListener("input", handleAnswerInput);
    el("answer").addEventListener("paste", markAnswerPaste);
    document.querySelectorAll("[data-font-size]").forEach((btn) => {
      btn.addEventListener("click", () => applyFontSizeMode(btn.dataset.fontSize));
    });
    function selectionTouchesNoCopy() {
      const selection = window.getSelection && window.getSelection();
      if (!selection || selection.rangeCount === 0) return false;
      const node = selection.getRangeAt(0).commonAncestorContainer;
      const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
      return !!(element && element.closest && element.closest(".no-copy"));
    }

    ["copy", "cut", "contextmenu", "dragstart"].forEach((eventName) => {
      document.addEventListener(eventName, (event) => {
        const targetBlocked = event.target && event.target.closest && event.target.closest(".no-copy");
        if (targetBlocked || selectionTouchesNoCopy()) event.preventDefault();
      });
    });

    renderFeedback({
      initial: true,
      evaluation: "-",
      overall: "問題を選び、回答を送信するとここにフィードバックが表示されます。",
      good: "--",
      improve: "--",
      next: "--"
    });
    loadProfile();
    loadVoiceInputSettings();
    initVoiceInput();
    applyFontSizeMode(preferenceStorage.getItem(FONT_SIZE_STORAGE_KEY) || "standard");
    applyTheme(preferenceStorage.getItem("ethics_theme_mode") || "modeA");
    if (restoreProblemCache()) {
      if (isProfileReady()) void syncWriting({ background: true });
    } else {
      void refreshWriting();
    }
