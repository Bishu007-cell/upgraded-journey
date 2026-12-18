import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installAuthInterceptor } from "./lib/authInterceptor";
import "./i18n";

installAuthInterceptor();

createRoot(document.getElementById("root")!).render(<App />);
