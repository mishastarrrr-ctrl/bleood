import { load } from "../pkg/wasm.js";

load()
  .then(() => import("./index.js"))
  .catch((e) => console.error("Error importing `index.js`:", e));
