// Dragging files between Files windows, the desktop, the Trash and the real device.
import { toast } from "./util.js";
import * as fs from "./fs.js";

function put(path, dir) {
  try {
    if (dir === fs.TRASH) fs.trash(path);
    else fs.move(path, fs.freeName(dir, fs.base(path)));
  } catch (err) { toast(err.message); }
}
export const DRAG = "application/x-bleood";
/** Let an element take files dragged from Files, the desktop, or the device. */
export function takesFiles(el, where, lit) {
  const dirOf = () => (typeof where === "function" ? where() : where);
  el.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.stopPropagation();
    lit?.classList.add("drop");
  });
  el.addEventListener("dragleave", () => lit?.classList.remove("drop"));
  el.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    lit?.classList.remove("drop");
    const dir = dirOf();
    const paths = e.dataTransfer.getData(DRAG);
    if (paths) JSON.parse(paths).forEach((p) => fs.parent(p) !== dir && p !== dir && put(p, dir));
    else if (e.dataTransfer.files.length) fs.bring(dir, e.dataTransfer.files).catch((err) => toast(err.message));
  });
}
