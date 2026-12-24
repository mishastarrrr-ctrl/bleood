// bleood: replaces wasm-pack's bundler glue. The wasm is built into this file, so nothing is fetched.
import bytes from "./sandtable.wasm";
import * as glue from "./sandtable_bg.js";

export let memory;

export async function load() {
  const { instance } = await WebAssembly.instantiate(bytes, { "./sandtable_bg.js": glue });
  memory = instance.exports.memory;
  glue.__wbg_set_wasm(instance.exports);
  instance.exports.__wbindgen_start();
}
