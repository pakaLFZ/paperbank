import { createRoot } from "react-dom/client";
import { App } from "./App";
import { followInputMode } from "./ui/inputMode";
import "./styles.css";

followInputMode();
createRoot(document.getElementById("root")!).render(<App />);
