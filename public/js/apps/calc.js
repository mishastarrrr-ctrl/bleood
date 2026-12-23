import { h } from "../util.js";
import { openWindow } from "../wm.js";

/** Recursive-descent evaluator: + - × ÷ ^ % and brackets. No eval(). */
export function solve(source) {
  const s = source.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,|\s/g, "");
  let i = 0;
  const sum = () => {
    let v = product();
    while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + product() : v - product();
    return v;
  };
  const product = () => {
    let v = unary();
    for (;;) {
      if (s[i] === "*") { i++; v *= unary(); }
      else if (s[i] === "/") { i++; v /= unary(); }
      else if (s[i] === "(") v *= unary();
      else return v;
    }
  };
  const unary = () => (s[i] === "-" ? (i++, -unary()) : s[i] === "+" ? (i++, unary()) : power());
  const power = () => {
    const v = atom();
    return s[i] === "^" ? (i++, v ** unary()) : v;
  };
  const atom = () => {
    let v;
    if (s[i] === "(") {
      i++;
      v = sum();
      if (s[i] === ")") i++;
    } else {
      const m = /^\d*\.?\d+(?:e[+-]?\d+)?|^\d+\.?/i.exec(s.slice(i));
      if (!m) throw new Error("Can't read that");
      i += m[0].length;
      v = Number(m[0]);
    }
    while (s[i] === "%") { i++; v /= 100; }
    return v;
  };
  const v = sum();
  if (i < s.length) throw new Error("Can't read that");
  return Number(v.toPrecision(12));
}

export default () => {
  const past = h("div.calc-past");
  const input = h("input.calc-in", { "aria-label": "Sum", inputMode: "none", autocomplete: "off", spellcheck: false });
  const preview = h("output.calc-out");
  let solved = false;

  const look = () => {
    preview.className = "calc-out";
    try { preview.textContent = /[^\d.]/.test(input.value) ? "= " + show(solve(input.value)) : ""; } catch { preview.textContent = ""; }
  };
  const show = (n) => (Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 10 }) : "undefined");
  const equals = () => {
    if (!input.value) return;
    try {
      const answer = solve(input.value);
      past.append(h("button", { onclick: () => { input.value = String(answer); look(); } }, h("span", input.value), h("b", show(answer))));
      past.scrollTop = past.scrollHeight;
      input.value = Number.isFinite(answer) ? String(answer) : "";
      preview.textContent = Number.isFinite(answer) ? "" : "You can't divide by zero";
      solved = true;
    } catch {
      preview.classList.add("bad");
      preview.textContent = "That sum isn't finished";
    }
  };
  const press = (key) => {
    if (key === "=") return equals();
    if (key === "C") input.value = "";
    else if (key === "⌫") input.value = input.value.slice(0, -1);
    else {
      if (solved && /[\d.(]/.test(key)) input.value = "";
      input.setRangeText(key, input.value ? input.selectionStart : 0, input.value ? input.selectionEnd : 0, "end");
    }
    solved = false;
    look();
    input.focus();
  };
  input.oninput = () => { input.value = input.value.replace(/\*/g, "×").replace(/\//g, "÷"); solved = false; look(); };
  input.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === "=") { e.preventDefault(); equals(); }
    else if (solved && /^[\d.(]$/.test(e.key)) input.value = "";
    if (e.key === "Escape") press("C");
  };
  const keys = ["C", "(", ")", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "⌫", "="];
  const names = { C: "Clear", "⌫": "Delete", "=": "Equals", "×": "Times", "÷": "Divided by", "-": "Minus", "+": "Plus" };
  const win = openWindow({
    app: "calc", title: "Calculator", w: 300, h: 440, minW: 250, minH: 360,
    content: h("div.calc", past, preview, input, h("div.pad", keys.map((k) =>
      h("button", { className: k === "=" ? "eq" : /[\d.]/.test(k) ? "" : "op", "aria-label": names[k], onclick: () => press(k) }, k)))),
  });
  input.focus();
  return win;
};
