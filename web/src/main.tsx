import { createRoot } from "react-dom/client";
import { App } from "./App";
import { holdWindowZoom } from "./ui/desktop";
import { followInputMode } from "./ui/inputMode";
import "./styles.css";

followInputMode();
holdWindowZoom();
createRoot(document.getElementById("root")!).render(<App />);
