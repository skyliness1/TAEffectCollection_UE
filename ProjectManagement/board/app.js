/* ==========================================================================
   DS_AITA_Lab — Local Offline Visual Kanban & AI Dashboard Client
   Zero external CDN dependencies. Communicates with Tools/PM_Dispatch/serve_board.py.
   ========================================================================== */

(() => {
  "use strict";

  const DEFAULT_COLUMNS = [
    { id: "backlog", title: "Backlog 待规划" },
    { id: "ready", title: "Ready 待派发" },
    { id: "dispatched", title: "Dispatched 执行中" },
    { id: "pm_review", title: "PM Review 初审" },
    { id: "user_acceptance", title: "User Acceptance 待验收" },
    { id: "done", title: "Done 已归档" },
  ];

  const EVAL_RATING_OPTIONS = [
    "待定",
    "A - 生产可用",
    "B - 辅助提效",
    "C - 仅限原型",
    "D - 不推荐",
  ];

  const EVAL_STATUS_OPTIONS = [
    { value: "pending", label: "pending 待测" },
    { value: "testing", label: "testing 实测中" },
    { value: "evaluated", label: "evaluated 已评测" },
    { value: "adopted", label: "adopted 已采纳" },
    { value: "rejected", label: "rejected 已淘汰" },
  ];

  const state = {
    board: null,
    evalData: null,
    evalDirty: false,
    assets: null,
    activeTab: "kanban",
    selectedTaskId: null,
    dragTaskId: null,
    filters: {
      phase: "all",
      engine: "all",
      priority: "all",
      search: "",
    },
  };

  // =========================================================================
  // DOM Helpers & Utilities
  // =========================================================================
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayDateString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function showToast(message, type = "info") {
    const container = $("toastContainer");
    const el = document.createElement("div");
    el.className = `toast toast-${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(6px)";
      el.style.transition = "all 0.2s ease";
      setTimeout(() => el.remove(), 220);
    }, 2600);
  }

  async function copyToClipboard(text, label) {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      showToast(`已复制 ${label}: ${text}`, "success");
    } catch {
      showToast(`复制失败，请手动复制`, "error");
    }
  }

  async function apiGet(url) {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function apiPost(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function getColumns() {
    if (state.board && Array.isArray(state.board.columns) && state.board.columns.length > 0) {
      return state.board.columns;
    }
    return DEFAULT_COLUMNS;
  }

  function getTasks() {
    return state.board && Array.isArray(state.board.tasks) ? state.board.tasks : [];
  }

  function getPhases() {
    return state.board && Array.isArray(state.board.phases) ? state.board.phases : [];
  }

  function getQaStats(task) {
    const gates = Array.isArray(task.qaGates) ? task.qaGates : [];
    const passed = gates.filter((g) => Boolean(g && g.passed)).length;
    return { passed, total: gates.length };
  }

  function getEngineBadgesHtml(engineStr) {
    const raw = (engineStr || "Unassigned").trim();
    const parts = raw.split(/\s*\+\s*/).filter(Boolean);
    return parts
      .map((part) => {
        const lower = part.toLowerCase();
        let cls = "tag-engine-default";
        if (lower.includes("codex")) cls = "tag-engine-codex";
        else if (lower.includes("antigravity")) cls = "tag-engine-antigravity";
        else if (lower.includes("banana") || lower.includes("gpt")) cls = "tag-engine-banana";
        return `<span class="tag ${cls}">${escapeHtml(part)}</span>`;
      })
      .join("");
  }

  // =========================================================================
  // Lightweight Offline Markdown Renderer (XSS-Safe)
  // =========================================================================
  function renderInlineMd(escapedLine) {
    let s = escapedLine;
    // Inline code
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    // Bold
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Italic
    s = s.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
    return s;
  }

  function renderMarkdown(mdText) {
    if (!mdText || !mdText.trim()) {
      return `<div class="md-placeholder">文档内容为空。</div>`;
    }
    const lines = mdText.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inCode = false;
    let codeLines = [];
    let inList = null; // 'ul' | 'ol'
    let tableBuffer = [];

    const flushList = () => {
      if (inList) {
        out.push(`</${inList}>`);
        inList = null;
      }
    };

    const flushTable = () => {
      if (tableBuffer.length === 0) return;
      if (tableBuffer.length >= 2 && /^\s*\|?[\s:-]+\|/.test(tableBuffer[1])) {
        const parseRow = (row) =>
          row
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => renderInlineMd(escapeHtml(c.trim())));
        const headers = parseRow(tableBuffer[0]);
        const bodyRows = tableBuffer.slice(2).map(parseRow);
        out.push("<table><thead><tr>" + headers.map((h) => `<th>${h}</th>`).join("") + "</tr></thead><tbody>");
        bodyRows.forEach((cols) => {
          out.push("<tr>" + cols.map((c) => `<td>${c}</td>`).join("") + "</tr>");
        });
        out.push("</tbody></table>");
      } else {
        tableBuffer.forEach((l) => out.push(`<p>${renderInlineMd(escapeHtml(l))}</p>`));
      }
      tableBuffer = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Fenced code blocks
      if (/^\s*```/.test(line)) {
        flushList();
        flushTable();
        if (!inCode) {
          inCode = true;
          codeLines = [];
        } else {
          out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
          inCode = false;
          codeLines = [];
        }
        continue;
      }
      if (inCode) {
        codeLines.push(line);
        continue;
      }

      // Tables
      if (/^\s*\|.+\|\s*$/.test(line)) {
        flushList();
        tableBuffer.push(line);
        continue;
      } else if (tableBuffer.length > 0) {
        flushTable();
      }

      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        continue;
      }

      // Headings
      const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        flushList();
        const level = headingMatch[1].length;
        out.push(`<h${level}>${renderInlineMd(escapeHtml(headingMatch[2]))}</h${level}>`);
        continue;
      }

      // Blockquote
      if (/^>\s?/.test(trimmed)) {
        flushList();
        out.push(`<blockquote>${renderInlineMd(escapeHtml(trimmed.replace(/^>\s?/, "")))}</blockquote>`);
        continue;
      }

      // Horizontal rule
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        flushList();
        out.push("<hr />");
        continue;
      }

      // Unordered list (including task checkboxes)
      const ulMatch = /^[-*+]\s+(.+)$/.exec(trimmed);
      if (ulMatch) {
        if (inList !== "ul") {
          flushList();
          inList = "ul";
          out.push("<ul>");
        }
        let itemText = ulMatch[1];
        let prefix = "";
        if (/^\[x\]\s+/i.test(itemText)) {
          prefix = "☑ ";
          itemText = itemText.replace(/^\[x\]\s+/i, "");
        } else if (/^\[\s\]\s+/.test(itemText)) {
          prefix = "☐ ";
          itemText = itemText.replace(/^\[\s\]\s+/, "");
        }
        out.push(`<li>${prefix}${renderInlineMd(escapeHtml(itemText))}</li>`);
        continue;
      }

      // Ordered list
      const olMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
      if (olMatch) {
        if (inList !== "ol") {
          flushList();
          inList = "ol";
          out.push("<ol>");
        }
        out.push(`<li>${renderInlineMd(escapeHtml(olMatch[1]))}</li>`);
        continue;
      }

      flushList();
      out.push(`<p>${renderInlineMd(escapeHtml(trimmed))}</p>`);
    }

    if (inCode) {
      out.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
    }
    flushList();
    flushTable();
    return out.join("\n");
  }

  // =========================================================================
  // Data Loading & Persistence
  // =========================================================================
  async function loadAllData(silent = false) {
    const icon = $("refreshIcon");
    if (icon) icon.classList.add("spinning");
    try {
      const [board, evalData, assets] = await Promise.all([
        apiGet("/api/board"),
        apiGet("/api/eval"),
        apiGet("/api/assets_summary"),
      ]);
      state.board = board;
      state.evalData = evalData;
      state.evalDirty = false;
      state.assets = assets;

      updateServerStatus(true);
      populatePhaseFilter();
      renderHeaderAndKpis();
      renderKanbanBoard();
      renderRoadmap();
      renderEvalMatrix();
      renderAssetsMonitor();

      if (state.selectedTaskId) {
        const stillExists = getTasks().some((t) => t.id === state.selectedTaskId);
        if (stillExists) {
          renderDrawerContent(state.selectedTaskId, false);
        } else {
          closeDrawer();
        }
      }

      if (!silent) {
        showToast("已刷新全部看板、评估与三区资产数据", "success");
      }
    } catch (err) {
      updateServerStatus(false);
      showToast(`数据加载失败: ${err.message}`, "error");
    } finally {
      if (icon) icon.classList.remove("spinning");
    }
  }

  async function refreshAssetsOnly() {
    try {
      state.assets = await apiGet("/api/assets_summary");
      renderAssetsMonitor();
      showToast("三区资产磁盘扫描已完成", "success");
    } catch (err) {
      showToast(`扫描资产失败: ${err.message}`, "error");
    }
  }

  async function saveBoard(successMessage) {
    if (!state.board) return false;
    if (state.board.project) {
      state.board.project.updatedAt = todayDateString();
    }
    try {
      await apiPost("/api/board", state.board);
      renderHeaderAndKpis();
      renderKanbanBoard();
      renderRoadmap();
      if (successMessage) {
        showToast(successMessage, "success");
      }
      return true;
    } catch (err) {
      showToast(`保存看板失败: ${err.message}`, "error");
      return false;
    }
  }

  async function saveEvalMatrix() {
    if (!state.evalData) return;
    if (!Array.isArray(state.evalData)) {
      state.evalData.updatedAt = todayDateString();
    }
    try {
      await apiPost("/api/eval", state.evalData);
      state.evalDirty = false;
      updateEvalDirtyUi();
      renderEvalSummary();
      showToast("AI 工业化评估矩阵已保存至 ai_eval_matrix.json", "success");
    } catch (err) {
      showToast(`保存评估矩阵失败: ${err.message}`, "error");
    }
  }

  function updateServerStatus(online) {
    const dot = $("serverStatusDot");
    const txt = $("serverStatusText");
    if (!dot || !txt) return;
    dot.classList.toggle("online", online);
    dot.classList.toggle("offline", !online);
    txt.textContent = online ? "Local Offline · Live" : "Disconnected";
  }

  // =========================================================================
  // Header & KPI Strip
  // =========================================================================
  function renderHeaderAndKpis() {
    const project = (state.board && state.board.project) || {};
    $("projectTitle").textContent = project.name || "DS_AITA_Lab — UE 5.8 TA & AI 工业化工作流";
    $("currentPhasePill").textContent = project.currentPhase || "Phase 0";

    const gitRemote = project.gitRemote || "未配置 Git Remote";
    const svnRepo = project.svnRepo || "file:///D:/VCS_Repos/TAEffectCollection_SVN";
    $("gitRemoteText").textContent = gitRemote;
    $("gitChip").dataset.copy = gitRemote;
    $("svnRepoText").textContent = svnRepo;
    $("svnChip").dataset.copy = svnRepo;
    $("boardUpdatedAt").textContent = `Updated: ${project.updatedAt || "--"}`;

    const tasks = getTasks();
    const total = tasks.length;
    const readyCount = tasks.filter((t) => t.status === "ready").length;
    const dispatchedCount = tasks.filter((t) => t.status === "dispatched").length;
    const pmReviewCount = tasks.filter((t) => t.status === "pm_review").length;
    const userAccCount = tasks.filter((t) => t.status === "user_acceptance").length;
    const waitingCount = pmReviewCount + userAccCount;
    const doneCount = tasks.filter((t) => t.status === "done").length;

    let qaPassed = 0;
    let qaTotal = 0;
    tasks.forEach((t) => {
      const s = getQaStats(t);
      qaPassed += s.passed;
      qaTotal += s.total;
    });

    // Weighted overall progress: status milestone + QA completion
    const statusWeight = {
      backlog: 0,
      ready: 0.05,
      dispatched: 0.35,
      pm_review: 0.65,
      user_acceptance: 0.85,
      done: 1.0,
    };
    let progressPct = 0;
    if (total > 0) {
      const sum = tasks.reduce((acc, t) => {
        const base = statusWeight[t.status] ?? 0;
        const qa = getQaStats(t);
        const qaRatio = qa.total > 0 ? qa.passed / qa.total : base;
        return acc + (t.status === "done" ? 1 : base * 0.7 + qaRatio * 0.3);
      }, 0);
      progressPct = Math.round((sum / total) * 100);
    }

    $("kpiTotal").textContent = String(total);
    $("kpiPhaseBreakdown").textContent = `覆盖 ${getPhases().length || 6} 个里程碑阶段`;
    $("kpiDispatched").textContent = String(dispatchedCount);
    $("kpiReadySub").textContent = `Ready 待派发: ${readyCount}`;
    $("kpiWaiting").textContent = String(waitingCount);
    $("kpiWaitingSub").textContent = `PM 初审: ${pmReviewCount} · 导演验收: ${userAccCount}`;
    $("kpiDone").textContent = String(doneCount);
    $("kpiQaSub").textContent = `QA 门禁通过: ${qaPassed} / ${qaTotal}`;
    $("kpiProgressPct").textContent = `${progressPct}%`;
    $("kpiProgressBar").style.width = `${progressPct}%`;
  }

  // =========================================================================
  // Tab 1: Kanban Board + Filters + Drag & Drop
  // =========================================================================
  function populatePhaseFilter() {
    const select = $("filterPhase");
    const prev = select.value || "all";
    const phases = getPhases();
    const taskPhases = [...new Set(getTasks().map((t) => t.phase).filter(Boolean))];
    const ids = phases.length > 0 ? phases.map((p) => p.id) : taskPhases;

    select.innerHTML = `<option value="all">全部阶段 (All Phases)</option>`;
    ids.forEach((pid) => {
      const pObj = phases.find((p) => p.id === pid);
      const label = pObj ? `${pObj.id} · ${pObj.name}` : pid;
      const opt = document.createElement("option");
      opt.value = pid;
      opt.textContent = label;
      select.appendChild(opt);
    });
    select.value = ids.includes(prev) ? prev : "all";
  }

  function getFilteredTasks() {
    const tasks = getTasks();
    const { phase, engine, priority, search } = state.filters;
    const q = search.trim().toLowerCase();

    return tasks.filter((t) => {
      if (phase !== "all" && t.phase !== phase) return false;
      if (priority !== "all" && t.priority !== priority) return false;
      if (engine !== "all") {
        const eng = (t.engine || "").toLowerCase();
        if (!eng.includes(engine.toLowerCase())) return false;
      }
      if (q) {
        const hay = `${t.id || ""} ${t.title || ""} ${t.module || ""} ${t.summary || ""} ${t.engine || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderKanbanBoard() {
    const boardEl = $("kanbanBoard");
    const columns = getColumns();
    const allTasks = getTasks();
    const filtered = getFilteredTasks();

    $("filteredCountText").textContent = `显示 ${filtered.length} / ${allTasks.length}`;

    boardEl.innerHTML = columns
      .map((col) => {
        const colTasks = filtered.filter((t) => t.status === col.id);
        const cardsHtml =
          colTasks.length > 0
            ? colTasks.map((t) => renderTaskCardHtml(t)).join("")
            : `<div class="column-empty">暂无任务 · 拖拽卡片至此</div>`;

        return `
          <div class="kanban-column col-${escapeHtml(col.id)}" data-column-id="${escapeHtml(col.id)}">
            <div class="column-header">
              <div class="column-title-wrap">
                <span class="col-dot"></span>
                <span class="column-title">${escapeHtml(col.title)}</span>
              </div>
              <span class="column-count">${colTasks.length}</span>
            </div>
            <div class="column-body" data-dropzone="${escapeHtml(col.id)}">
              ${cardsHtml}
            </div>
          </div>
        `;
      })
      .join("");

    attachKanbanInteractions();
  }

  function renderTaskCardHtml(task) {
    const qa = getQaStats(task);
    const qaPct = qa.total > 0 ? Math.round((qa.passed / qa.total) * 100) : 0;
    const qaDoneCls = qa.total > 0 && qa.passed === qa.total ? "qa-complete" : "";
    const delivCount = Array.isArray(task.deliverables) ? task.deliverables.length : 0;
    const priority = task.priority || "P2";

    return `
      <article class="task-card" draggable="true" data-task-id="${escapeHtml(task.id)}">
        <div class="card-top-row">
          <span class="task-id">${escapeHtml(task.id)}</span>
          <span class="priority-badge priority-${escapeHtml(priority)}">${escapeHtml(priority)}</span>
        </div>
        <div class="card-title">${escapeHtml(task.title)}</div>
        ${task.module ? `<div class="card-module">${escapeHtml(task.module)}</div>` : ""}
        <div class="card-tags">
          ${task.phase ? `<span class="tag tag-phase">${escapeHtml(task.phase)}</span>` : ""}
          ${getEngineBadgesHtml(task.engine)}
        </div>
        <div class="card-footer">
          <span class="qa-pill ${qaDoneCls}" title="QA 门禁通过进度">
            <span>QA ${qa.passed}/${qa.total}</span>
            <span class="qa-mini-bar"><span style="width:${qaPct}%"></span></span>
          </span>
          <span class="card-deliverable-hint">${delivCount} 项交付物</span>
        </div>
      </article>
    `;
  }

  function attachKanbanInteractions() {
    const cards = document.querySelectorAll(".task-card");
    cards.forEach((card) => {
      card.addEventListener("click", () => {
        const taskId = card.dataset.taskId;
        if (taskId) openDrawer(taskId);
      });

      card.addEventListener("dragstart", (e) => {
        state.dragTaskId = card.dataset.taskId;
        card.classList.add("dragging");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", state.dragTaskId);
        }
      });

      card.addEventListener("dragend", () => {
        card.classList.remove("dragging");
        state.dragTaskId = null;
        document.querySelectorAll(".kanban-column.drag-over").forEach((el) => el.classList.remove("drag-over"));
      });
    });

    const columns = document.querySelectorAll(".kanban-column");
    columns.forEach((colEl) => {
      colEl.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
        colEl.classList.add("drag-over");
      });

      colEl.addEventListener("dragleave", (e) => {
        if (!colEl.contains(e.relatedTarget)) {
          colEl.classList.remove("drag-over");
        }
      });

      colEl.addEventListener("drop", async (e) => {
        e.preventDefault();
        colEl.classList.remove("drag-over");
        const targetStatus = colEl.dataset.columnId;
        const taskId = state.dragTaskId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        if (!taskId || !targetStatus) return;
        await moveTaskStatus(taskId, targetStatus);
      });
    });
  }

  async function moveTaskStatus(taskId, newStatus) {
    const task = getTasks().find((t) => t.id === taskId);
    if (!task || task.status === newStatus) return;

    const prevStatus = task.status;
    const prevUpdated = task.updatedAt;
    task.status = newStatus;
    task.updatedAt = todayDateString();

    const colTitle = (getColumns().find((c) => c.id === newStatus) || { title: newStatus }).title;
    const ok = await saveBoard(`${task.id} 已移至「${colTitle}」`);
    if (!ok) {
      task.status = prevStatus;
      task.updatedAt = prevUpdated;
      renderKanbanBoard();
    } else if (state.selectedTaskId === taskId) {
      renderDrawerContent(taskId, false);
    }
  }

  // =========================================================================
  // Right-hand Task Detail Drawer
  // =========================================================================
  function openDrawer(taskId) {
    state.selectedTaskId = taskId;
    $("drawerBackdrop").classList.remove("hidden");
    $("taskDrawer").classList.remove("hidden");
    renderDrawerContent(taskId, true);
  }

  function closeDrawer() {
    state.selectedTaskId = null;
    $("drawerBackdrop").classList.add("hidden");
    $("taskDrawer").classList.add("hidden");
  }

  async function renderDrawerContent(taskId, fetchMd = true) {
    const task = getTasks().find((t) => t.id === taskId);
    if (!task) return;

    const priority = task.priority || "P2";
    $("drawerBadges").innerHTML = `
      <span class="task-id">${escapeHtml(task.id)}</span>
      <span class="priority-badge priority-${escapeHtml(priority)}">${escapeHtml(priority)}</span>
      ${task.phase ? `<span class="tag tag-phase">${escapeHtml(task.phase)}</span>` : ""}
      ${task.module ? `<span class="tag tag-phase">${escapeHtml(task.module)}</span>` : ""}
      ${getEngineBadgesHtml(task.engine)}
    `;
    $("drawerTitle").textContent = task.title || task.id;

    // Status dropdown
    const statusSelect = $("drawerStatusSelect");
    statusSelect.innerHTML = getColumns()
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`)
      .join("");
    statusSelect.value = task.status || "backlog";

    // Session ID & Notes
    $("drawerSessionInput").value = task.sessionId || "";
    $("drawerSummary").textContent = task.summary || "暂无摘要描述。";
    $("drawerNotes").value = task.notes || "";

    // Deliverables
    const deliverables = Array.isArray(task.deliverables) ? task.deliverables : [];
    $("drawerDeliverables").innerHTML =
      deliverables.length > 0
        ? deliverables.map((d) => `<li>${escapeHtml(d)}</li>`).join("")
        : `<li class="muted-path">暂无交付物条目</li>`;

    // Interactive QA Gate Checkboxes
    const qaGates = Array.isArray(task.qaGates) ? task.qaGates : [];
    const qaStats = getQaStats(task);
    const counterEl = $("drawerQaCounter");
    counterEl.textContent = `${qaStats.passed} / ${qaStats.total}`;
    counterEl.classList.toggle("qa-complete", qaStats.total > 0 && qaStats.passed === qaStats.total);

    const qaListEl = $("drawerQaList");
    if (qaGates.length === 0) {
      qaListEl.innerHTML = `<div class="md-placeholder">该任务尚未配置 QA 门禁检查项。</div>`;
    } else {
      qaListEl.innerHTML = qaGates
        .map(
          (gate, idx) => `
          <label class="qa-check-item ${gate.passed ? "passed" : ""}">
            <input type="checkbox" data-qa-index="${idx}" ${gate.passed ? "checked" : ""} />
            <span>${escapeHtml(gate.item || gate.label || String(gate))}</span>
          </label>
        `
        )
        .join("");

      qaListEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.addEventListener("change", async () => {
          const idx = Number(cb.dataset.qaIndex);
          if (!task.qaGates || !task.qaGates[idx]) return;
          const prev = Boolean(task.qaGates[idx].passed);
          task.qaGates[idx].passed = cb.checked;
          task.updatedAt = todayDateString();
          const ok = await saveBoard(`已更新 ${task.id} 的 QA 门禁状态`);
          if (!ok) {
            task.qaGates[idx].passed = prev;
          }
          renderDrawerContent(taskId, false);
        });
      });
    }

    // Load Markdown task file
    const mdContainer = $("drawerMarkdown");
    const taskFile = task.taskFile || "";
    $("drawerTaskFilePath").textContent = taskFile || "未关联任务卡文件";

    if (fetchMd) {
      if (!taskFile) {
        mdContainer.innerHTML = `<div class="md-placeholder">该任务尚未关联 Markdown 任务卡文件。</div>`;
        return;
      }
      mdContainer.innerHTML = `<div class="md-placeholder">正在加载 ${escapeHtml(taskFile)} ...</div>`;
      try {
        const res = await apiGet(`/api/task?path=${encodeURIComponent(taskFile)}`);
        // Ensure drawer hasn't switched tasks while awaiting
        if (state.selectedTaskId === taskId) {
          mdContainer.innerHTML = renderMarkdown(res.content || "");
        }
      } catch (err) {
        if (state.selectedTaskId === taskId) {
          mdContainer.innerHTML = `<div class="md-placeholder">暂未找到任务卡文件（${escapeHtml(taskFile)}）：${escapeHtml(err.message)}</div>`;
        }
      }
    }
  }

  // =========================================================================
  // Tab 2: 20-Week Roadmap
  // =========================================================================
  function renderRoadmap() {
    const grid = $("roadmapGrid");
    const phases = getPhases();
    const tasks = getTasks();

    if (phases.length === 0) {
      grid.innerHTML = `<div class="panel-card" style="padding:20px;">暂无阶段路线图数据。</div>`;
      return;
    }

    grid.innerHTML = phases
      .map((phase) => {
        const pTasks = tasks.filter((t) => t.phase === phase.id);
        const doneTasks = pTasks.filter((t) => t.status === "done").length;
        const computedPct =
          pTasks.length > 0
            ? Math.max(Number(phase.progress || 0), Math.round((doneTasks / pTasks.length) * 100))
            : Number(phase.progress || 0);
        const statusCls = `status-${phase.status || "pending"}`;
        const pillCls = `phase-status-${phase.status || "pending"}`;
        const statusText =
          phase.status === "in_progress"
            ? "进行中"
            : phase.status === "done"
            ? "已完成"
            : "待启动";

        const tasksHtml =
          pTasks.length > 0
            ? pTasks
                .map(
                  (t) => `
                  <button type="button" class="phase-task-item" data-open-task="${escapeHtml(t.id)}">
                    <span class="phase-task-left">
                      <span class="task-id">${escapeHtml(t.id)}</span>
                      <span class="phase-task-title">${escapeHtml(t.title)}</span>
                    </span>
                    <span class="mini-status-chip mini-status-${escapeHtml(t.status)}">${escapeHtml(t.status)}</span>
                  </button>
                `
                )
                .join("")
            : `<div class="column-empty">该阶段暂无细化任务卡</div>`;

        return `
          <div class="phase-card ${escapeHtml(statusCls)}">
            <div class="phase-card-head">
              <div>
                <div class="phase-id-row">
                  <span class="task-id">${escapeHtml(phase.id)}</span>
                  <span class="phase-week-badge">${escapeHtml(phase.weeks || "")}</span>
                </div>
                <h3 class="phase-name">${escapeHtml(phase.name || phase.id)}</h3>
              </div>
              <span class="phase-status-pill ${escapeHtml(pillCls)}">${statusText}</span>
            </div>

            <div>
              <div class="phase-progress-meta">
                <span>任务完成 ${doneTasks} / ${pTasks.length}</span>
                <span class="mono">${computedPct}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width: ${Math.min(100, Math.max(0, computedPct))}%"></div>
              </div>
            </div>

            <div class="phase-tasks-list">
              ${tasksHtml}
            </div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll("[data-open-task]").forEach((btn) => {
      btn.addEventListener("click", () => openDrawer(btn.dataset.openTask));
    });
  }

  // =========================================================================
  // Tab 3: AI Industrial Evaluation Matrix
  // =========================================================================
  function getEvalEntries() {
    if (!state.evalData) return [];
    if (Array.isArray(state.evalData)) return state.evalData;
    if (Array.isArray(state.evalData.entries)) return state.evalData.entries;
    state.evalData.entries = [];
    return state.evalData.entries;
  }

  function updateEvalDirtyUi() {
    const badge = $("evalDirtyBadge");
    if (badge) badge.classList.toggle("hidden", !state.evalDirty);
  }

  function renderEvalSummary() {
    const entries = getEvalEntries();
    const total = entries.length;
    const scored = entries.filter((e) => typeof e.qualityScore === "number" && e.qualityScore >= 1 && e.qualityScore <= 5);
    const avgScore =
      scored.length > 0
        ? (scored.reduce((s, e) => s + e.qualityScore, 0) / scored.length).toFixed(2)
        : "--";
    const adopted = entries.filter((e) => e.status === "adopted" || e.status === "evaluated").length;
    const pending = entries.filter((e) => !e.status || e.status === "pending").length;

    $("evalSummaryStrip").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">评估管线环节</div>
        <div class="kpi-value">${total}</div>
        <div class="kpi-sub">覆盖概设、建模、贴图、PCG、天象与角色</div>
      </div>
      <div class="kpi-card kpi-accent-cyan">
        <div class="kpi-label">平均质量分 (1–5)</div>
        <div class="kpi-value">${avgScore}</div>
        <div class="kpi-sub">已评分环节: ${scored.length} / ${total}</div>
      </div>
      <div class="kpi-card kpi-accent-emerald">
        <div class="kpi-label">已评测 / 已采纳</div>
        <div class="kpi-value">${adopted}</div>
        <div class="kpi-sub">工业化验证闭环</div>
      </div>
      <div class="kpi-card kpi-accent-amber">
        <div class="kpi-label">待测队列 Pending</div>
        <div class="kpi-value">${pending}</div>
        <div class="kpi-sub">更新日期: ${escapeHtml((state.evalData && state.evalData.updatedAt) || "--")}</div>
      </div>
    `;
  }

  function renderScoreStars(score) {
    if (typeof score !== "number" || score < 1 || score > 5) return "☆☆☆☆☆";
    return "★".repeat(score) + "☆".repeat(5 - score);
  }

  function renderEvalMatrix() {
    renderEvalSummary();
    updateEvalDirtyUi();

    const tbody = $("evalTableBody");
    const entries = getEvalEntries();

    if (entries.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="md-placeholder" style="text-align:center;padding:24px;">暂无评估项，点击右上角「+ 新增评估项」开始记录。</td></tr>`;
      return;
    }

    tbody.innerHTML = entries
      .map((row, idx) => {
        const ratingVal = row.industrialRating || "待定";
        const ratingChoices = EVAL_RATING_OPTIONS.includes(ratingVal)
          ? EVAL_RATING_OPTIONS
          : [ratingVal, ...EVAL_RATING_OPTIONS];

        const statusVal = row.status || "pending";
        const scoreVal = row.qualityScore === null || row.qualityScore === undefined ? "" : String(row.qualityScore);

        return `
          <tr data-eval-index="${idx}">
            <td><span class="eval-id-pill">${escapeHtml(row.id || `EVAL-0${idx + 1}`)}</span></td>
            <td><strong>${escapeHtml(row.stage || "")}</strong></td>
            <td><span class="muted-path" style="color:var(--text-secondary)">${escapeHtml(row.aiTools || "")}</span></td>
            <td>
              <select class="cell-select" data-field="qualityScore">
                <option value="" ${scoreVal === "" ? "selected" : ""}>待评分</option>
                ${[1, 2, 3, 4, 5]
                  .map((n) => `<option value="${n}" ${scoreVal === String(n) ? "selected" : ""}>${n} 分</option>`)
                  .join("")}
              </select>
              <span class="score-stars">${renderScoreStars(row.qualityScore)}</span>
            </td>
            <td>
              <input type="text" class="cell-input mono" data-field="speedup" value="${escapeHtml(row.speedup || "")}" placeholder="如 3.0x" />
            </td>
            <td>
              <select class="cell-select" data-field="industrialRating">
                ${ratingChoices
                  .map((r) => `<option value="${escapeHtml(r)}" ${r === ratingVal ? "selected" : ""}>${escapeHtml(r)}</option>`)
                  .join("")}
              </select>
            </td>
            <td>
              <select class="cell-select" data-field="status">
                ${EVAL_STATUS_OPTIONS.map(
                  (opt) => `<option value="${opt.value}" ${opt.value === statusVal ? "selected" : ""}>${opt.label}</option>`
                ).join("")}
              </select>
            </td>
            <td>
              <input type="text" class="cell-input" data-field="humanIntervention" value="${escapeHtml(row.humanIntervention || "")}" />
            </td>
            <td>
              <input type="text" class="cell-input" data-field="notes" value="${escapeHtml(row.notes || "")}" />
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-field]").forEach((inputEl) => {
      const eventName = inputEl.tagName === "SELECT" ? "change" : "input";
      inputEl.addEventListener(eventName, () => {
        const tr = inputEl.closest("tr");
        const idx = Number(tr.dataset.evalIndex);
        const field = inputEl.dataset.field;
        const entry = entries[idx];
        if (!entry) return;

        if (field === "qualityScore") {
          entry.qualityScore = inputEl.value === "" ? null : Number(inputEl.value);
          const starEl = inputEl.parentElement.querySelector(".score-stars");
          if (starEl) starEl.textContent = renderScoreStars(entry.qualityScore);
          renderEvalSummary();
        } else {
          entry[field] = inputEl.value;
          if (field === "status") renderEvalSummary();
        }

        state.evalDirty = true;
        updateEvalDirtyUi();
      });
    });
  }

  function addEvalRow() {
    const entries = getEvalEntries();
    const nextNum = String(entries.length + 1).padStart(2, "0");
    entries.push({
      id: `EVAL-${nextNum}`,
      stage: "新增管线环节",
      aiTools: "待填写 AI 工具链",
      qualityScore: null,
      speedup: "待测",
      humanIntervention: "待补充人工校验要点",
      industrialRating: "待定",
      status: "pending",
      notes: "",
    });
    state.evalDirty = true;
    renderEvalMatrix();
    showToast(`已新增 EVAL-${nextNum}，请编辑后点击「保存评估矩阵」`, "info");
  }

  // =========================================================================
  // Tab 4: Three-Zone Asset Monitor
  // =========================================================================
  function formatMb(mb) {
    const n = Number(mb || 0);
    if (n >= 100) return n.toFixed(1);
    if (n >= 1) return n.toFixed(2);
    return n.toFixed(3);
  }

  function renderAssetsMonitor() {
    if (!state.assets || !state.assets.zones) return;
    const { ai_sandbox, art_source, content_ds_aita } = state.assets.zones;
    $("assetsUpdatedAt").textContent = `扫描时间: ${state.assets.generated_at || "--"}`;

    $("zoneCards").innerHTML = `
      <div class="zone-card">
        <div class="zone-card-top">
          <span class="zone-title">AI_Sandbox/</span>
          <span class="pill pill-warn">Unversioned</span>
        </div>
        <div class="zone-metrics">
          <div class="zone-metric-box">
            <div class="zone-metric-label">文件数</div>
            <div class="zone-metric-val">${ai_sandbox.file_count}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">体积 (MB)</div>
            <div class="zone-metric-val">${formatMb(ai_sandbox.total_mb)}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">Manifest</div>
            <div class="zone-metric-val">${ai_sandbox.manifest_count}</div>
          </div>
        </div>
        <div class="zone-path" title="${escapeHtml(ai_sandbox.path)}">${escapeHtml(ai_sandbox.path)}</div>
      </div>

      <div class="zone-card">
        <div class="zone-card-top">
          <span class="zone-title">ArtSource/</span>
          <span class="pill ${art_source.has_svn ? "pill-svn" : "pill-warn"}">${art_source.has_svn ? "SVN Bound" : "SVN Missing"}</span>
        </div>
        <div class="zone-metrics">
          <div class="zone-metric-box">
            <div class="zone-metric-label">文件数</div>
            <div class="zone-metric-val">${art_source.file_count}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">体积 (MB)</div>
            <div class="zone-metric-val">${formatMb(art_source.total_mb)}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">Manifest</div>
            <div class="zone-metric-val">${art_source.manifest_count}</div>
          </div>
        </div>
        <div class="zone-path" title="${escapeHtml(art_source.path)}">${escapeHtml(art_source.path)}</div>
      </div>

      <div class="zone-card">
        <div class="zone-card-top">
          <span class="zone-title">Content/DS_AITA/</span>
          <span class="pill ${content_ds_aita.has_svn ? "pill-svn" : "pill-warn"}">${content_ds_aita.has_svn ? "SVN Bound" : "SVN Missing"}</span>
        </div>
        <div class="zone-metrics">
          <div class="zone-metric-box">
            <div class="zone-metric-label">DS_AITA 文件</div>
            <div class="zone-metric-val">${content_ds_aita.file_count}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">体积 (MB)</div>
            <div class="zone-metric-val">${formatMb(content_ds_aita.total_mb)}</div>
          </div>
          <div class="zone-metric-box">
            <div class="zone-metric-label">Content 总计</div>
            <div class="zone-metric-val">${content_ds_aita.content_total_files}</div>
          </div>
        </div>
        <div class="zone-path" title="${escapeHtml(content_ds_aita.path)}">${escapeHtml(content_ds_aita.path)}</div>
      </div>
    `;

    $("artSourceSvnBadge").textContent = art_source.has_svn ? "SVN Active" : "Not Bound";
    $("contentSvnBadge").textContent = content_ds_aita.has_svn ? "SVN Active" : "Not Bound";

    $("artSourceTableBody").innerHTML = (art_source.subfolders || [])
      .map(
        (sub) => `
        <tr>
          <td class="mono"><strong>${escapeHtml(sub.name)}</strong></td>
          <td style="color:var(--text-secondary)">${escapeHtml(sub.description || "")}</td>
          <td class="num">${sub.file_count}</td>
          <td class="num">${formatMb(sub.total_mb)}</td>
          <td class="num">${sub.manifest_count}</td>
        </tr>
      `
      )
      .join("");

    $("ueContentTableBody").innerHTML = (content_ds_aita.subfolders || [])
      .map(
        (sub) => `
        <tr>
          <td class="mono"><strong>${escapeHtml(sub.name)}</strong></td>
          <td class="mono" style="color:var(--text-muted)">/Game/DS_AITA/${escapeHtml(sub.name)}</td>
          <td class="num">${sub.file_count}</td>
          <td class="num">${formatMb(sub.total_mb)}</td>
        </tr>
      `
      )
      .join("");
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function bindEvents() {
    // Tab switching
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        state.activeTab = target;
        document.querySelectorAll(".tab-btn").forEach((b) => {
          const isActive = b.dataset.tab === target;
          b.classList.toggle("active", isActive);
          b.setAttribute("aria-selected", String(isActive));
        });
        document.querySelectorAll(".tab-panel").forEach((p) => {
          p.classList.toggle("active", p.id === `tab-${target}`);
        });
      });
    });

    // Copy chips
    $("gitChip").addEventListener("click", () => copyToClipboard($("gitChip").dataset.copy, "Git Remote"));
    $("svnChip").addEventListener("click", () => copyToClipboard($("svnChip").dataset.copy, "Local SVN"));

    // Refresh buttons
    $("btnRefreshAll").addEventListener("click", () => loadAllData(false));
    $("btnRefreshAssets").addEventListener("click", () => refreshAssetsOnly());

    // Kanban Filters
    $("filterPhase").addEventListener("change", (e) => {
      state.filters.phase = e.target.value;
      renderKanbanBoard();
    });
    $("filterEngine").addEventListener("change", (e) => {
      state.filters.engine = e.target.value;
      renderKanbanBoard();
    });
    $("filterPriority").addEventListener("change", (e) => {
      state.filters.priority = e.target.value;
      renderKanbanBoard();
    });
    $("filterSearch").addEventListener("input", (e) => {
      state.filters.search = e.target.value;
      renderKanbanBoard();
    });
    $("btnResetFilters").addEventListener("click", () => {
      state.filters = { phase: "all", engine: "all", priority: "all", search: "" };
      $("filterPhase").value = "all";
      $("filterEngine").value = "all";
      $("filterPriority").value = "all";
      $("filterSearch").value = "";
      renderKanbanBoard();
    });

    // Drawer controls
    $("btnCloseDrawer").addEventListener("click", closeDrawer);
    $("drawerBackdrop").addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.selectedTaskId) {
        closeDrawer();
      }
    });

    $("drawerStatusSelect").addEventListener("change", async (e) => {
      if (!state.selectedTaskId) return;
      await moveTaskStatus(state.selectedTaskId, e.target.value);
    });

    $("btnSaveSession").addEventListener("click", async () => {
      const task = getTasks().find((t) => t.id === state.selectedTaskId);
      if (!task) return;
      task.sessionId = $("drawerSessionInput").value.trim();
      task.updatedAt = todayDateString();
      await saveBoard(`已保存 ${task.id} 的 Session ID`);
    });

    $("btnSaveNotes").addEventListener("click", async () => {
      const task = getTasks().find((t) => t.id === state.selectedTaskId);
      if (!task) return;
      task.notes = $("drawerNotes").value;
      task.updatedAt = todayDateString();
      await saveBoard(`已保存 ${task.id} 的 PM / 导演备注`);
    });

    // Eval Matrix actions
    $("btnSaveEval").addEventListener("click", saveEvalMatrix);
    $("btnAddEvalRow").addEventListener("click", addEvalRow);
  }

  // Boot
  document.addEventListener("DOMContentLoaded", () => {
    bindEvents();
    loadAllData(true);
  });
})();
