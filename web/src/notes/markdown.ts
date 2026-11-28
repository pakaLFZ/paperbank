import katex from "katex";
import MarkdownIt, { type StateBlock, type StateInline } from "markdown-it";
import { server } from "../api";

export function renderMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "html" });
}

function inlineMath(state: StateInline, silent: boolean): boolean {
  if (state.src[state.pos] !== "$" || state.src[state.pos + 1] === "$") return false;
  const start = state.pos + 1;
  let end = start;
  while ((end = state.src.indexOf("$", end)) !== -1) {
    if (state.src[end - 1] !== "\\") break;
    end += 1;
  }
  if (end === -1 || end === start || /\s/.test(state.src[start]) || /\s/.test(state.src[end - 1])) return false;
  if (!silent) {
    const token = state.push("math_inline", "math", 0);
    token.content = state.src.slice(start, end);
  }
  state.pos = end + 1;
  return true;
}

function blockMath(state: StateBlock, startLine: number, endLine: number, silent: boolean): boolean {
  const begin = state.bMarks[startLine] + state.tShift[startLine];
  if (state.src.slice(begin, begin + 2) !== "$$") return false;
  const firstLine = state.src.slice(begin + 2, state.eMarks[startLine]);
  if (firstLine.trim().endsWith("$$") && firstLine.trim().length > 2) {
    if (silent) return true;
    const token = state.push("math_block", "math", 0);
    token.content = firstLine.trim().slice(0, -2);
    state.line = startLine + 1;
    return true;
  }
  let line = startLine;
  const lines = [firstLine];
  while (++line < endLine) {
    const text = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
    if (text.trim().endsWith("$$")) {
      lines.push(text.trim().slice(0, -2));
      if (silent) return true;
      const token = state.push("math_block", "math", 0);
      token.content = lines.join("\n");
      state.line = line + 1;
      return true;
    }
    lines.push(text);
  }
  return false;
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: true });
md.inline.ruler.after("escape", "math_inline", inlineMath);
md.block.ruler.before("fence", "math_block", blockMath, { alt: ["paragraph", "reference", "blockquote", "list"] });
md.renderer.rules.math_inline = (tokens, index) => renderMath(tokens[index].content, false);
md.renderer.rules.math_block = (tokens, index) => `<div class="my-2 overflow-x-auto">${renderMath(tokens[index].content, true)}</div>`;
const defaultLink = md.renderer.rules.link_open;
md.renderer.rules.link_open = (tokens, index, options, env, self) => {
  if (String(tokens[index].attrGet("href") ?? "").startsWith("/read/")) {
    tokens[index].attrSet("class", "mention");
  } else {
    tokens[index].attrSet("target", "_blank");
    tokens[index].attrSet("rel", "noreferrer");
  }
  return defaultLink ? defaultLink(tokens, index, options, env, self) : self.renderToken(tokens, index, options);
};

const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, index, options, env, self) => {
  tokens[index].attrSet("src", server(String(tokens[index].attrGet("src") ?? "")));
  return defaultImage(tokens, index, options, env, self);
};

export function renderMarkdown(text: string): string {
  return md.render(text);
}
