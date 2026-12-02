import { createRoot } from "react-dom/client";
import "./styles/global.css";
import { App } from "./App";
import { ForgeStore, StoreProvider } from "./store";
import { getStorage } from "./lib/storage";
import { applyTheme, loadSettings } from "./lib/settings";

applyTheme(loadSettings().theme);

const store = new ForgeStore(getStorage());
const container = document.getElementById("root");
if (!container) throw new Error("Root element is missing from index.html");

// No StrictMode: the CodeMirror view holds real editor state and should be
// created exactly once per mount in production builds.
createRoot(container).render(
  <StoreProvider store={store}>
    <App store={store} />
  </StoreProvider>,
);
