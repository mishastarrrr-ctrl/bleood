import { h, ask, toast } from "../util.js";
import { openWindow } from "../wm.js";
import { download } from "./files.js";
import * as fs from "../fs.js";

export default ({ path, fresh = false } = {}) => {
  let file = path || fs.freeName("/Documents", "note.txt");
  let timer = null;
  let dirty = false;
  const status = h("span.muted");
  const count = h("span.muted");
  const text = h("textarea.page", { value: fresh || !path ? "" : fs.read(file), placeholder: "Start typing. It saves as you go.", "aria-label": "Note text", spellcheck: true });

  function save() {
    clearTimeout(timer);
    if (!dirty) return;
    try {
      fs.write(file, text.value);
      dirty = false;
      status.textContent = "Saved";
    } catch (err) {
      status.textContent = "Not saved";
      toast(err.message);
    }
  }
  function measure() {
    const words = text.value.trim().split(/\s+/).filter(Boolean).length;
    count.textContent = `${words} ${words === 1 ? "word" : "words"}`;
  }
  text.oninput = () => {
    dirty = true;
    status.textContent = "Saving…";
    clearTimeout(timer);
    timer = setTimeout(save, 500);
    measure();
  };
  text.onkeydown = (e) => {
    if (e.key === "Tab") { e.preventDefault(); text.setRangeText("  ", text.selectionStart, text.selectionEnd, "end"); text.oninput(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
  };

  async function rename() {
    const name = await ask({ title: "Rename note", value: fs.base(file), ok: "Rename" });
    if (!name) return;
    save();
    const to = fs.join(fs.parent(file), name.replaceAll("/", "-"));
    try {
      if (fs.exists(file)) fs.move(file, to);
      file = to;
      win.setTitle(fs.base(file));
    } catch (err) { toast(err.message); }
  }

  const win = openWindow({
    app: "notes", title: fs.base(file), w: 560, h: 460,
    content: [text, h("div.foot", count, status, h("span.grow"), h("button.btn", { onclick: rename }, "Rename"),
      h("button.btn", { onclick: () => { dirty = true; save(); download(file); } }, "Download"))],
  });
  win.on("close", save);
  measure();
  text.focus();
  return win;
};
