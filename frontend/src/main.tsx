import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation } from "react-router-dom";
import { AccountPage, Alerts, Private, ResetPage, Saved, SignIn, VerifyPage } from "./Account";
import { Exams } from "./Exams";
import { Landing } from "./Landing";
import { Privacy } from "./Privacy";
import { ReportPage, SamplePage } from "./ReportPage";
import { SessionProvider, Shell } from "./shared";
import "./style.css";

function ScrollUp() {
  const { pathname } = useLocation();
  useEffect(() => { if (!location.hash) scrollTo(0, 0); }, [pathname]);
  return null;
}

createRoot(document.getElementById("root")!).render(<StrictMode><BrowserRouter><SessionProvider><ScrollUp /><Routes>
  <Route path="/" element={<Landing />} />
  <Route path="/sample" element={<SamplePage />} />
  <Route path="/report/:id" element={<ReportPage />} />
  <Route path="/signin" element={<SignIn />} />
  <Route path="/saved" element={<Private>{() => <Saved />}</Private>} />
  <Route path="/exams" element={<Private>{() => <Exams />}</Private>} />
  <Route path="/alerts" element={<Private>{user => <Alerts user={user} />}</Private>} />
  <Route path="/account" element={<Private>{user => <AccountPage user={user} />}</Private>} />
  <Route path="/privacy" element={<Privacy />} />
  <Route path="/verify" element={<VerifyPage />} />
  <Route path="/reset" element={<ResetPage />} />
  <Route path="*" element={<Shell><main className="narrow"><div className="panel"><h1>Page not found</h1><Link to="/">Go to the start</Link></div></main></Shell>} />
</Routes></SessionProvider></BrowserRouter></StrictMode>);
