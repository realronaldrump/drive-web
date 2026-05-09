const state = {
  path: "/",
  entries: [],
  selected: new Set(),
  sort: { key: "name", dir: "asc" },
  search: "",
  health: null,
  movePath: "/",
  sizeRequestId: 0,
  sizePollTimer: null,
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const icons = {
  "arrow-up": '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  audio:
    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  "chevron-right": '<path d="m9 18 6-6-6-6"/>',
  "download":
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  edit:
    '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  file:
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  "file-search":
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h5"/><path d="M14 2v6h6"/><circle cx="16" cy="16" r="3"/><path d="m21 21-2.2-2.2"/>',
  "file-text":
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
  folder:
    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.2a2 2 0 0 1-1.6-.8L10.4 4A2 2 0 0 0 8.8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  "folder-plus":
    '<path d="M12 10v6"/><path d="M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.2a2 2 0 0 1-1.6-.8L10.4 4A2 2 0 0 0 8.8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  "hard-drive":
    '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.5 5.5 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.5A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.5Z"/><line x1="6" x2="6.01" y1="16" y2="16"/><line x1="10" x2="10.01" y1="16" y2="16"/>',
  image:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  move: '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>',
  pdf:
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 16h1.5a1.5 1.5 0 0 0 0-3H8v5"/><path d="M13 13v5h1.2a2.8 2.8 0 0 0 0-5Z"/><path d="M18 13h-2v5"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-9 9 9.8 9.8 0 0 1-6.7-2.7L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 9-9 9.8 9.8 0 0 1 6.7 2.7L21 8"/><path d="M21 3v5h-5"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  trash:
    '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  upload:
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  video:
    '<path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/>',
};

function icon(name) {
  const body = icons[name] || icons.file;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

function fillIconTargets(root = document) {
  root.querySelectorAll("[data-icon]").forEach((node) => {
    node.innerHTML = icon(node.dataset.icon);
  });
}

function setButton(button, iconName, label) {
  button.innerHTML = `${icon(iconName)}<span class="button-label">${label}</span>`;
  button.title = label;
  button.setAttribute("aria-label", label);
}

function isFileDrag(event) {
  return Array.from(event.dataTransfer?.types || []).includes("Files");
}

async function apiJson(url, options = {}) {
  const headers = options.body instanceof FormData ? {} : { "Content-Type": "application/json" };
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401) {
    showLogin();
  }
  if (!response.ok) {
    throw new Error(payload.error || response.statusText);
  }
  return payload;
}

function jsonBody(data) {
  return JSON.stringify(data);
}

function encodePath(path) {
  return encodeURIComponent(path);
}

function basename(path) {
  if (path === "/") return "/";
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] || "/";
}

function parentPath(path) {
  if (path === "/") return "/";
  const parts = path.split("/").filter(Boolean);
  parts.pop();
  return parts.length ? `/${parts.join("/")}` : "/";
}

function joinPath(base, name) {
  return `${base === "/" ? "" : base}/${name}`;
}

function formatBytes(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

function formatDate(epoch) {
  if (!epoch) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(epoch * 1000));
}

function folderSizeLabel(entry) {
  if (!entry.isDir) return formatBytes(entry.size);
  if (entry.sizeStatus === "ready" && Number.isFinite(entry.size)) return formatBytes(entry.size);
  if (entry.sizeStatus === "pending") return "Calculating";
  if (entry.sizeStatus === "error") return "Unavailable";
  return "";
}

function toast(message, type = "info") {
  const node = document.createElement("div");
  node.className = `toast ${type === "error" ? "error" : ""}`;
  node.textContent = message;
  $("#toastRegion").append(node);
  setTimeout(() => node.remove(), 4200);
}

function showLogin() {
  $("#loginView").hidden = false;
  $("#appView").hidden = true;
  $("#password").value = "";
  setTimeout(() => $("#username").focus(), 0);
}

function showApp() {
  $("#loginView").hidden = true;
  $("#appView").hidden = false;
}

async function initSession() {
  try {
    await apiJson("/api/me");
    showApp();
    await Promise.all([loadHealth(), loadList("/")]);
  } catch {
    showLogin();
  }
}

async function loadHealth() {
  state.health = await apiJson("/api/health");
  const usage = state.health.usage;
  const percent = usage.total ? Math.round((usage.used / usage.total) * 100) : 0;
  $("#storageSummary").textContent = state.health.mounted
    ? `${formatBytes(usage.free)} free on ${state.health.hostname}`
    : `Drive root is not a mount`;
  $("#storageMeter").style.width = `${percent}%`;
  $("#storageNumbers").textContent = `${formatBytes(usage.used)} used of ${formatBytes(usage.total)}`;
}

async function loadList(path = state.path) {
  const data = await apiJson(`/api/list?path=${encodePath(path)}`);
  if (state.sizePollTimer) {
    clearTimeout(state.sizePollTimer);
    state.sizePollTimer = null;
  }
  state.sizeRequestId += 1;
  state.path = data.path;
  state.entries = data.entries.map((entry) =>
    entry.isDir && entry.sizeStatus === "unknown" ? { ...entry, sizeStatus: "pending" } : entry,
  );
  state.selected.clear();
  renderAll();
  requestFolderSizes(state.sizeRequestId);
}

function visibleEntries() {
  const search = state.search.trim().toLowerCase();
  const entries = search
    ? state.entries.filter((entry) => entry.name.toLowerCase().includes(search))
    : [...state.entries];
  const direction = state.sort.dir === "asc" ? 1 : -1;
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    let result = 0;
    if (state.sort.key === "name") {
      result = a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });
    } else {
      result = (a[state.sort.key] || 0) - (b[state.sort.key] || 0);
    }
    return result * direction;
  });
  return entries;
}

function renderAll() {
  renderBreadcrumbs(state.path, $("#breadcrumbs"), loadList);
  $("#upButton").disabled = state.path === "/";
  renderTable();
  updateActionState();
  renderPreviewEmpty();
}

async function requestFolderSizes(requestId, attempt = 0) {
  if (requestId !== state.sizeRequestId) return;
  const folders = state.entries.filter(
    (entry) =>
      entry.isDir &&
      entry.sizeStatus !== "ready" &&
      entry.sizeStatus !== "error" &&
      !entry.path.includes("/.Spotlight-V100/"),
  );
  if (!folders.length) return;

  try {
    const data = await apiJson("/api/sizes", {
      method: "POST",
      body: jsonBody({ paths: folders.map((entry) => entry.path) }),
    });
    if (requestId !== state.sizeRequestId) return;

    let changed = false;
    for (const entry of state.entries) {
      const size = data.sizes?.[entry.path];
      if (!size) continue;
      if (entry.sizeStatus !== size.status || entry.size !== size.size) {
        entry.sizeStatus = size.status;
        entry.size = size.size;
        changed = true;
      }
    }

    if (changed) {
      renderTable();
      if (state.selected.size === 1) {
        const selected = state.entries.find((entry) => entry.path === [...state.selected][0]);
        if (selected) renderPreview(selected);
      }
    }

    const stillPending = state.entries.some(
      (entry) => entry.isDir && entry.sizeStatus === "pending",
    );
    if (stillPending && requestId === state.sizeRequestId) {
      const delay = attempt < 3 ? 1200 : 3500;
      state.sizePollTimer = setTimeout(() => {
        requestFolderSizes(requestId, attempt + 1);
      }, delay);
    }
  } catch (error) {
    if (requestId === state.sizeRequestId) toast(error.message, "error");
  }
}

function renderBreadcrumbs(path, container, navigate) {
  container.replaceChildren();
  const root = document.createElement("button");
  root.className = "crumb";
  root.type = "button";
  root.textContent = "Drive";
  root.addEventListener("click", () => navigate("/"));
  container.append(root);

  let current = "";
  for (const part of path.split("/").filter(Boolean)) {
    current += `/${part}`;
    const target = current;
    const sep = document.createElement("span");
    sep.className = "crumb-separator";
    sep.innerHTML = icon("chevron-right");
    const button = document.createElement("button");
    button.className = "crumb";
    button.type = "button";
    button.textContent = part;
    button.addEventListener("click", () => navigate(target));
    container.append(sep, button);
  }
}

function renderTable() {
  const body = $("#fileTableBody");
  body.replaceChildren();
  const entries = visibleEntries();
  $("#emptyState").hidden = entries.length !== 0;

  for (const entry of entries) {
    const row = document.createElement("tr");
    row.className = `file-row ${state.selected.has(entry.path) ? "selected" : ""}`;
    row.dataset.path = entry.path;
    row.dataset.kind = entry.kind;

    const selectCell = document.createElement("td");
    selectCell.className = "select-col";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.selected.has(entry.path);
    checkbox.setAttribute("aria-label", `Select ${entry.name}`);
    checkbox.addEventListener("change", () => {
      setSelected(entry.path, checkbox.checked);
    });
    selectCell.append(checkbox);

    const nameCell = document.createElement("td");
    const nameButton = document.createElement("button");
    nameButton.className = "file-name-button";
    nameButton.type = "button";
    nameButton.innerHTML = `<span class="file-icon">${icon(iconForEntry(entry))}</span>`;
    const nameText = document.createElement("span");
    nameText.textContent = entry.name;
    nameButton.append(nameText);
    nameButton.addEventListener("click", () => openEntry(entry));
    nameCell.append(nameButton);

    const modifiedCell = document.createElement("td");
    modifiedCell.className = "muted-cell";
    modifiedCell.textContent = formatDate(entry.modified);

    const sizeCell = document.createElement("td");
    sizeCell.className = "muted-cell";
    sizeCell.textContent = folderSizeLabel(entry);
    if (entry.isDir && entry.sizeStatus === "pending") {
      sizeCell.classList.add("size-pending");
    }

    row.addEventListener("click", (event) => {
      if (event.target.closest("button,input")) return;
      const single = !(event.metaKey || event.ctrlKey || event.shiftKey);
      if (single) state.selected.clear();
      setSelected(entry.path, !state.selected.has(entry.path));
    });
    row.addEventListener("dblclick", () => openEntry(entry));

    row.append(selectCell, nameCell, modifiedCell, sizeCell);
    body.append(row);
  }

  const visiblePaths = entries.map((entry) => entry.path);
  $("#selectAll").checked =
    visiblePaths.length > 0 && visiblePaths.every((path) => state.selected.has(path));
}

function iconForEntry(entry) {
  if (entry.kind === "folder") return "folder";
  if (["image", "video", "audio", "pdf"].includes(entry.kind)) return entry.kind;
  if (["text", "code", "document", "spreadsheet", "presentation"].includes(entry.kind)) {
    return "file-text";
  }
  return "file";
}

function setSelected(path, selected, rerender = true) {
  if (selected) {
    state.selected.add(path);
  } else {
    state.selected.delete(path);
  }
  if (rerender) renderTable();
  updateActionState();
  if (state.selected.size === 1) {
    const entry = state.entries.find((item) => item.path === [...state.selected][0]);
    if (entry) renderPreview(entry);
  } else {
    renderPreviewEmpty();
  }
}

function updateActionState() {
  const count = state.selected.size;
  $("#renameButton").disabled = count !== 1;
  $("#moveButton").disabled = count === 0;
  $("#deleteButton").disabled = count === 0;
  $("#downloadButton").disabled = count === 0;
}

async function openEntry(entry) {
  if (entry.isDir) {
    await loadList(entry.path);
    return;
  }
  state.selected.clear();
  state.selected.add(entry.path);
  renderTable();
  updateActionState();
  renderPreview(entry);
}

function renderPreviewEmpty() {
  $("#previewPanel").innerHTML = `
    <div class="preview-empty">
      ${icon("file-search")}
      <p>Select a file</p>
    </div>
  `;
}

async function renderPreview(entry) {
  const panel = $("#previewPanel");
  panel.replaceChildren();

  const header = document.createElement("div");
  header.className = "preview-header";
  const title = document.createElement("div");
  title.className = "preview-title";
  title.innerHTML = `<span class="file-icon">${icon(iconForEntry(entry))}</span>`;
  const titleText = document.createElement("span");
  titleText.textContent = entry.name;
  title.append(titleText);

  const meta = document.createElement("div");
  meta.className = "preview-meta";
  meta.textContent = `${entry.isDir ? folderSizeLabel(entry) || "Folder" : formatBytes(entry.size)} · ${formatDate(entry.modified)}`;

  const actions = document.createElement("div");
  actions.className = "preview-actions";
  const download = document.createElement("button");
  download.className = "tool-button";
  download.type = "button";
  download.innerHTML = `${icon("download")}<span class="button-label">Download</span>`;
  download.addEventListener("click", () => downloadEntry(entry));
  const rename = document.createElement("button");
  rename.className = "tool-button";
  rename.type = "button";
  rename.innerHTML = `${icon("edit")}<span class="button-label">Rename</span>`;
  rename.addEventListener("click", () => renameSelected());
  actions.append(download, rename);
  header.append(title, meta, actions);

  const body = document.createElement("div");
  body.className = "preview-body";
  panel.append(header, body);

  if (entry.isDir) {
    const open = document.createElement("button");
    open.className = "primary";
    open.type = "button";
    open.textContent = "Open folder";
    open.addEventListener("click", () => loadList(entry.path));
    body.append(open);
    return;
  }

  const rawUrl = `/api/raw?path=${encodePath(entry.path)}`;
  if (entry.kind === "image") {
    const img = document.createElement("img");
    img.className = "preview-media";
    img.src = rawUrl;
    img.alt = entry.name;
    body.append(img);
  } else if (entry.kind === "video") {
    const video = document.createElement("video");
    video.className = "preview-media";
    video.src = rawUrl;
    video.controls = true;
    body.append(video);
  } else if (entry.kind === "audio") {
    const audio = document.createElement("audio");
    audio.src = rawUrl;
    audio.controls = true;
    audio.style.width = "100%";
    body.append(audio);
  } else if (entry.kind === "pdf") {
    const frame = document.createElement("iframe");
    frame.className = "preview-media";
    frame.src = rawUrl;
    frame.style.height = "62vh";
    body.append(frame);
  } else if (["text", "code"].includes(entry.kind) && entry.size <= 2 * 1024 * 1024) {
    const pre = document.createElement("pre");
    pre.className = "preview-text";
    pre.textContent = "Loading";
    body.append(pre);
    try {
      const payload = await apiJson(`/api/text?path=${encodePath(entry.path)}`);
      pre.textContent = payload.truncated ? `${payload.text}\n\n[truncated]` : payload.text;
    } catch (error) {
      pre.textContent = error.message;
    }
  } else {
    const note = document.createElement("p");
    note.className = "preview-meta";
    note.textContent = entry.mime || "File";
    body.append(note);
  }
}

function selectedEntries() {
  return [...state.selected]
    .map((path) => state.entries.find((entry) => entry.path === path))
    .filter(Boolean);
}

async function createFolder() {
  const name = await askText({
    title: "New folder",
    label: "Name",
    submitText: "Create",
  });
  if (!name) return;
  await apiJson("/api/mkdir", {
    method: "POST",
    body: jsonBody({ path: state.path, name }),
  });
  toast("Folder created");
  await loadList(state.path);
}

async function renameSelected() {
  const [entry] = selectedEntries();
  if (!entry) return;
  const name = await askText({
    title: "Rename",
    label: "Name",
    value: entry.name,
    submitText: "Rename",
  });
  if (!name || name === entry.name) return;
  await apiJson("/api/rename", {
    method: "POST",
    body: jsonBody({ path: entry.path, newName: name }),
  });
  toast("Renamed");
  await loadList(state.path);
}

async function deleteSelected() {
  const entries = selectedEntries();
  if (!entries.length) return;
  const ok = await askConfirm({
    title: "Delete",
    message:
      entries.length === 1
        ? `Delete ${entries[0].name}?`
        : `Delete ${entries.length} selected items?`,
    action: "Delete",
  });
  if (!ok) return;
  await apiJson("/api/delete", {
    method: "POST",
    body: jsonBody({ paths: entries.map((entry) => entry.path) }),
  });
  toast("Deleted");
  await loadList(state.path);
}

async function moveSelected() {
  const entries = selectedEntries();
  if (!entries.length) return;
  const destination = await chooseMoveDestination(state.path);
  if (!destination) return;
  await apiJson("/api/move", {
    method: "POST",
    body: jsonBody({ paths: entries.map((entry) => entry.path), destination }),
  });
  toast("Moved");
  await loadList(state.path);
}

function downloadEntry(entry) {
  window.location.href = `/api/download?path=${encodePath(entry.path)}`;
}

async function downloadSelected() {
  const entries = selectedEntries();
  if (!entries.length) return;
  if (entries.length === 1) {
    downloadEntry(entries[0]);
    return;
  }
  const response = await fetch("/api/zip", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: jsonBody({ paths: entries.map((entry) => entry.path) }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || response.statusText);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "drive-selection.zip";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function askText({ title, label, value = "", submitText = "Save" }) {
  const dialog = $("#textDialog");
  const input = $("#textDialogInput");
  $("#textDialogTitle").textContent = title;
  $("#textDialogLabel").textContent = label;
  $("#textDialogSubmit").textContent = submitText;
  $("#textDialogError").textContent = "";
  input.value = value;

  return new Promise((resolve) => {
    const form = dialog.querySelector("form");
    const submit = (event) => {
      if (event.submitter?.value !== "default") return;
      event.preventDefault();
      const next = input.value.trim();
      if (!next || next.includes("/") || next.includes("\\")) {
        $("#textDialogError").textContent = "Enter a valid name";
        return;
      }
      dialog.close("default");
    };
    const close = () => {
      form.removeEventListener("submit", submit);
      dialog.removeEventListener("close", close);
      resolve(dialog.returnValue === "default" ? input.value.trim() : null);
    };
    form.addEventListener("submit", submit);
    dialog.addEventListener("close", close);
    dialog.showModal();
    input.focus();
    input.select();
  });
}

function askConfirm({ title, message, action }) {
  const dialog = $("#confirmDialog");
  $("#confirmTitle").textContent = title;
  $("#confirmMessage").textContent = message;
  $("#confirmSubmit").textContent = action;
  return new Promise((resolve) => {
    const close = () => {
      dialog.removeEventListener("close", close);
      resolve(dialog.returnValue === "default");
    };
    dialog.addEventListener("close", close);
    dialog.showModal();
  });
}

async function chooseMoveDestination(initialPath) {
  const dialog = $("#moveDialog");
  state.movePath = initialPath || "/";

  async function loadMovePath(path) {
    const data = await apiJson(`/api/list?path=${encodePath(path)}`);
    state.movePath = data.path;
    renderBreadcrumbs(state.movePath, $("#moveBreadcrumbs"), loadMovePath);
    $("#moveUpButton").disabled = state.movePath === "/";
    const list = $("#moveFolderList");
    list.replaceChildren();
    const folders = data.entries.filter((entry) => entry.isDir);
    if (!folders.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No folders";
      list.append(empty);
    }
    for (const folder of folders) {
      const button = document.createElement("button");
      button.className = "move-folder";
      button.type = "button";
      button.innerHTML = icon("folder");
      const name = document.createElement("span");
      name.textContent = folder.name;
      button.append(name);
      button.addEventListener("click", () => loadMovePath(folder.path));
      list.append(button);
    }
  }

  $("#moveUpButton").onclick = () => loadMovePath(parentPath(state.movePath));
  $("#moveUpButton").innerHTML = icon("arrow-up");
  await loadMovePath(state.movePath);

  return new Promise((resolve) => {
    const close = () => {
      dialog.removeEventListener("close", close);
      resolve(dialog.returnValue === "default" ? state.movePath : null);
    };
    dialog.addEventListener("close", close);
    dialog.showModal();
  });
}

function showProgress(label, percent = 0) {
  $("#progressToast").hidden = false;
  $("#progressText").textContent = label;
  $("#progressPercent").textContent = `${Math.round(percent)}%`;
  $("#progressBar").style.width = `${Math.max(0, Math.min(100, percent))}%`;
}

function hideProgress() {
  $("#progressToast").hidden = true;
  $("#progressBar").style.width = "0%";
}

async function uploadFiles(fileList, overwrite = false) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  const form = new FormData();
  for (const file of files) {
    form.append("files", file, file.name);
  }

  const status = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/upload?path=${encodePath(state.path)}&overwrite=${overwrite ? "1" : "0"}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        showProgress("Uploading", (event.loaded / event.total) * 100);
      } else {
        showProgress("Uploading", 0);
      }
    };
    xhr.onload = () => {
      hideProgress();
      const payload = JSON.parse(xhr.responseText || "{}");
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(payload);
      } else {
        const error = new Error(payload.error || xhr.statusText);
        error.status = xhr.status;
        reject(error);
      }
    };
    xhr.onerror = () => {
      hideProgress();
      reject(new Error("Upload failed"));
    };
    xhr.send(form);
  }).catch(async (error) => {
    if (error.status === 409 && !overwrite) {
      const ok = await askConfirm({
        title: "Replace",
        message: error.message,
        action: "Replace",
      });
      if (ok) return uploadFiles(files, true);
    }
    throw error;
  });

  if (status) {
    toast(files.length === 1 ? "Uploaded" : `${files.length} files uploaded`);
    await loadList(state.path);
  }
}

function wireEvents() {
  setButton($("#uploadButton"), "upload", "Upload");
  setButton($("#newFolderButton"), "folder-plus", "New folder");
  setButton($("#downloadButton"), "download", "Download");
  setButton($("#renameButton"), "edit", "Rename");
  setButton($("#moveButton"), "move", "Move");
  setButton($("#deleteButton"), "trash", "Delete");
  $("#refreshButton").innerHTML = icon("refresh");
  $("#logoutButton").innerHTML = icon("logout");
  $("#upButton").innerHTML = icon("arrow-up");
  fillIconTargets();

  $("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("#loginError").textContent = "";
    try {
      await apiJson("/api/login", {
        method: "POST",
        body: jsonBody({
          username: $("#username").value,
          password: $("#password").value,
        }),
      });
      showApp();
      await Promise.all([loadHealth(), loadList("/")]);
    } catch (error) {
      $("#loginError").textContent = error.message;
    }
  });

  $("#logoutButton").addEventListener("click", async () => {
    await apiJson("/api/logout", { method: "POST", body: "{}" }).catch(() => {});
    showLogin();
  });

  $("#refreshButton").addEventListener("click", () => {
    Promise.all([loadHealth(), loadList(state.path)]).catch((error) => toast(error.message, "error"));
  });
  $("#homeButton").addEventListener("click", () => loadList("/").catch((error) => toast(error.message, "error")));
  $("#upButton").addEventListener("click", () => loadList(parentPath(state.path)).catch((error) => toast(error.message, "error")));
  $("#uploadButton").addEventListener("click", () => $("#fileInput").click());
  $("#fileInput").addEventListener("change", (event) => {
    uploadFiles(event.target.files).catch((error) => toast(error.message, "error"));
    event.target.value = "";
  });
  $("#newFolderButton").addEventListener("click", () => createFolder().catch((error) => toast(error.message, "error")));
  $("#renameButton").addEventListener("click", () => renameSelected().catch((error) => toast(error.message, "error")));
  $("#moveButton").addEventListener("click", () => moveSelected().catch((error) => toast(error.message, "error")));
  $("#deleteButton").addEventListener("click", () => deleteSelected().catch((error) => toast(error.message, "error")));
  $("#downloadButton").addEventListener("click", () => downloadSelected().catch((error) => toast(error.message, "error")));

  $("#searchInput").addEventListener("input", (event) => {
    state.search = event.target.value;
    renderTable();
  });

  $("#selectAll").addEventListener("change", (event) => {
    const entries = visibleEntries();
    if (event.target.checked) {
      entries.forEach((entry) => state.selected.add(entry.path));
    } else {
      entries.forEach((entry) => state.selected.delete(entry.path));
    }
    renderTable();
    updateActionState();
    if (state.selected.size === 1) {
      const entry = state.entries.find((item) => item.path === [...state.selected][0]);
      if (entry) renderPreview(entry);
    } else {
      renderPreviewEmpty();
    }
  });

  $$(".sort-button").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.sort;
      if (state.sort.key === key) {
        state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
      } else {
        state.sort = { key, dir: "asc" };
      }
      renderTable();
    });
  });

  const surface = $(".file-surface");
  let dragDepth = 0;
  surface.addEventListener("dragenter", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth += 1;
    $("#dropOverlay").hidden = false;
  });
  surface.addEventListener("dragover", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  surface.addEventListener("dragleave", (event) => {
    if (!isFileDrag(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) $("#dropOverlay").hidden = true;
  });
  surface.addEventListener("drop", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    dragDepth = 0;
    $("#dropOverlay").hidden = true;
    uploadFiles(event.dataTransfer.files).catch((error) => toast(error.message, "error"));
  });
  window.addEventListener("blur", () => {
    dragDepth = 0;
    $("#dropOverlay").hidden = true;
  });
}

document.addEventListener("DOMContentLoaded", () => {
  wireEvents();
  initSession();
});
