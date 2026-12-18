/*
 * Which input the reader last used: a pointer or the keyboard, on <html data-input>. A button pressed with the mouse
 * keeps focus, and pressing a tool's letter afterwards made the browser draw its keyboard focus ring around it; the
 * ring is drawn only while the keyboard is moving focus (styles.css), so clicking a tool never leaves a black frame.
 */
const KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

export function followInputMode(): void {
  const root = document.documentElement;
  root.dataset.input = "pointer";
  window.addEventListener("pointerdown", () => (root.dataset.input = "pointer"), true);
  window.addEventListener("keydown", (event) => {
    if (KEYS.has(event.key)) root.dataset.input = "keyboard";
  }, true);
}
