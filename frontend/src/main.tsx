import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { Cursor } from "@/components/cursor";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { useTitle } from "@/lib/hooks";
import { useScroll } from "@/lib/scroll";
import { SessionProvider } from "@/lib/session";
import { AccountPage, Alerts, Panel, Private, ResetPage, Saved, SignIn, VerifyPage } from "@/pages/account";
import { Exams } from "@/pages/exams";
import { Landing } from "@/pages/landing";
import { Privacy } from "@/pages/privacy";
import { ReportPage, SamplePage } from "@/pages/report";
import "@/styles/globals.css";

function Scroll() { useScroll(); return null; }

function NotFound() {
  useTitle("Page not found");
  return <Shell><Panel title="Page not found"><p className="text-soft">Check the address, or paste a hackathon link below.</p><Button asChild><Link to="/">Go to the start</Link></Button></Panel></Shell>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><BrowserRouter><SessionProvider><Scroll /><Routes>
  <Route path="/" element={<Landing />} />
  <Route path="/sample" element={<SamplePage />} />
  <Route path="/report/:id" element={<ReportPage />} />
  <Route path="/signin" element={<SignIn />} />
  <Route path="/saved" element={<Private>{() => <Saved />}</Private>} />
  <Route path="/exams" element={<Private bare>{() => <Exams />}</Private>} />
  <Route path="/alerts" element={<Private>{user => <Alerts user={user} />}</Private>} />
  <Route path="/account" element={<Private bare>{user => <AccountPage user={user} />}</Private>} />
  <Route path="/privacy" element={<Privacy />} />
  <Route path="/verify" element={<VerifyPage />} />
  <Route path="/reset" element={<ResetPage />} />
  <Route path="*" element={<NotFound />} />
</Routes></SessionProvider></BrowserRouter><Cursor /></StrictMode>);
