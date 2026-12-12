import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./styles/tokens.css";

// Route owners: /p -> src/public (Luna B), /ops + / -> src/ops (Luna C). Each exports default App.
const PublicApp = lazy(() => import("./public/App"));
const OpsApp = lazy(() => import("./ops/App"));
const Landing = lazy(() => import("./ops/Landing"));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={<div className="min-h-full bg-bg" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/p/*" element={<PublicApp />} />
          <Route path="/ops/*" element={<OpsApp />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>,
);
