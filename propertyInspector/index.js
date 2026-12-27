const keyForm = document.getElementById("key");
const themeForm = document.getElementById("theme");
const SINGLE = ["playpause", "previous", "next", "stop", "shuffle", "repeat", "seekback", "seekforward", "volumedown", "volumeup", "mute"];
let send = () => {};
let type = ""; // the action this page belongs to
let settings = {};
let theme = {};
let players = [];
let presets = { layouts: [], looks: [], saved: [] };
const widgetSelect = document.getElementById("widget");
const designSelect = document.getElementById("design");

const fields = (form) => [...form.elements].filter((el) => el.name && !el.closest("label").hidden);

function show() {
  for (const el of fields(keyForm)) {
    if (el.type === "text" && el === document.activeElement) continue; // do not disturb typing
    const value = settings[el.name];
    if (el.type === "checkbox") el.checked = value === true;
    else el.value = value ?? theme[el.dataset.theme] ?? el.dataset.default ?? "";
    if (el.type === "range") el.nextElementSibling.value = el.value;
  }
  const options = [["", "Automatic"], ["spotify", "Prefer Spotify"]];
  for (const { id, name } of players) options.push([id, `Only ${name}`]);
  themeForm.elements.player.replaceChildren(...options.map(([value, text]) => new Option(text, value)));
  showDesigns();
  for (const el of fields(themeForm)) {
    if (el.type === "checkbox") el.checked = theme[el.name] === true;
    else el.value = theme[el.name] ?? "";
    if (el.type === "color") el.disabled = theme.autoColors === true;
  }
}

function showDesigns() {
  const chosen = designSelect.value;
  designSelect.replaceChildren(
    ...[["Layouts", presets.layouts], ["Looks", presets.looks], ["Saved", presets.saved]]
      .filter(([, names]) => names.length)
      .map(([label, names]) => {
        const group = document.createElement("optgroup");
        group.label = label;
        group.append(...names.map((name) => new Option(name, name)));
        return group;
      }),
  );
  if (chosen) designSelect.value = chosen;
  if (!designSelect.value) designSelect.selectedIndex = 0;
  showDelete();
}

function showDelete() {
  document.getElementById("remove").hidden = !presets.saved.includes(designSelect.value);
}

/** Shows only the settings that apply to what the key displays. */
function refresh() {
  const isTile = type === "tile";
  document.getElementById("widgetRow").hidden = !isTile;
  if (isTile) widgetSelect.value = settings.widget ?? "";
  const shown = (isTile && settings.widget) || type;
  for (const label of keyForm.querySelectorAll("[data-for]")) label.hidden = !label.dataset.for.split(" ").includes(shown);
  keyForm.dataset.empty = shown === "tile";
  document.getElementById("heading").textContent = [...SINGLE, "tile"].includes(shown) ? "This key" : "This key and its connected neighbours";
  show();
}

function read(el) {
  if (el.type === "checkbox") return el.checked || undefined;
  if (el.type === "range") return Number(el.value);
  return el.value || undefined;
}

/** Dragging in a color picker fires many events; send only the last one. */
function debounce(fn) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, 120);
  };
}
const saveKey = debounce(() => send("setSettings", settings));
const saveTheme = debounce(() => request({ theme }));

keyForm.addEventListener("input", ({ target }) => {
  if (!target.name) return; // the widget list and the file button have their own handlers
  settings = { ...settings, [target.name]: read(target) };
  if (target.type === "range") target.nextElementSibling.value = target.value;
  saveKey();
});
themeForm.addEventListener("input", ({ target }) => {
  const value = target.name === "scrollFps" ? Number(target.value) : target.value;
  theme = { ...theme, [target.name]: target.type === "checkbox" ? target.checked : value };
  show();
  saveTheme();
});
document.getElementById("resetKey").addEventListener("click", () => {
  settings = settings.widget ? { widget: settings.widget } : {};
  show();
  saveKey();
});
document.getElementById("resetTheme").addEventListener("click", () => {
  request({ theme: {} }); // the plugin fills in its defaults
  request({ request: "state" });
});
/** Control Deck replaces the browser's file dialog and hands back a path, possibly encoded as a URL. */
function toPath(raw) {
  let path = String(raw).replace(/^C:\\fakepath\\/i, "").replace(/^file:\/+/i, "");
  try {
    path = decodeURIComponent(path);
  } catch {} // a plain path may contain a % of its own
  return /^[a-z]:[\\/]/i.test(path) ? path : null; // an ordinary browser hides the path
}
const pickers = {
  browse(path) {
    settings = { ...settings, image: path };
    show();
    saveKey();
  },
  import: (path) => request({ import: path }),
};
let picker = "browse";
function picked(raw) {
  const path = toPath(raw);
  if (path) pickers[picker](path);
}
for (const id of Object.keys(pickers)) {
  const input = document.getElementById(id);
  input.addEventListener("click", () => (picker = id));
  input.addEventListener("change", () => {
    picked(input.value);
    input.value = ""; // so the same file can be chosen again
  });
}
window.onFilePickerReturn = (json) => picked([JSON.parse(json)].flat()[0]);

widgetSelect.addEventListener("change", () => {
  settings = widgetSelect.value ? { widget: widgetSelect.value } : {}; // settings of the old widget mean nothing to the new one
  refresh();
  saveKey();
});

const request = (body) => send("sendToPlugin", body);
designSelect.addEventListener("change", showDelete);
for (const button of document.querySelectorAll("[data-request]")) {
  button.addEventListener("click", () => request({ [button.dataset.request]: designSelect.value }));
}
document.getElementById("save").addEventListener("click", () => request({ save: document.getElementById("designName").value }));

for (const form of [keyForm, themeForm, document.getElementById("designs")]) form.addEventListener("submit", (e) => e.preventDefault());

// Called by Control Deck.
window.connectElgatoStreamDeckSocket = (port, uuid, registerEvent, _app, info) => {
  const { action, payload } = JSON.parse(info);
  type = action.split(".").pop();
  settings = payload?.settings ?? {};
  refresh();

  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  send = (event, body) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ event, action, context: uuid, payload: body }));
  };
  socket.onopen = () => {
    socket.send(JSON.stringify({ event: registerEvent, uuid }));
    request({ request: "state" });
  };
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.event === "didReceiveSettings") settings = msg.payload.settings ?? {};
    else if (msg.event === "sendToPropertyInspector") {
      ({ theme, players, presets } = msg.payload);
      if (msg.payload.settings) settings = msg.payload.settings;
      document.getElementById("message").textContent = msg.payload.message;
    } else return;
    refresh();
  };
};
