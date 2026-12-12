import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import "./styles/tokens.css";
import { isVenueId, setVenue } from "@shared/venue";

// ?venue=nibiru | beach_please picks the starting layout (a live server still decides once connected).
const startVenue = new URLSearchParams(window.location.search).get("venue");
if (isVenueId(startVenue)) setVenue(startVenue);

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
