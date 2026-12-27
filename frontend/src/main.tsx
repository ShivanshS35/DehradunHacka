import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { useTitle } from "@/lib/hooks";
import { SessionProvider } from "@/lib/session";
import { AccountPage, Alerts, Panel, Private, ResetPage, Saved, SignIn, VerifyPage } from "@/pages/account";
import { Exams } from "@/pages/exams";
import { Landing } from "@/pages/landing";
import { Privacy } from "@/pages/privacy";
import { ReportPage, SamplePage } from "@/pages/report";
import { JoinRoom, RoomPage, Rooms } from "@/pages/rooms";
import "@/styles/globals.css";

function ScrollUp() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  // Back and forward keep the place the browser remembers.
  useEffect(() => { if (!location.hash && how !== "POP") scrollTo({ top: 0, behavior: "instant" }); }, [pathname]);
  return null;
}

function NotFound() {
  useTitle("Page not found");
  return <Shell><Panel title="Page not found"><p className="text-soft">Check the address, or paste a hackathon link above.</p><Button asChild><Link to="/">Go to the start</Link></Button></Panel></Shell>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><BrowserRouter><SessionProvider><ScrollUp /><Routes>
  <Route path="/" element={<Landing />} />
  <Route path="/sample" element={<SamplePage />} />
  <Route path="/report/:id" element={<ReportPage />} />
  <Route path="/signin" element={<SignIn />} />
  <Route path="/saved" element={<Private>{() => <Saved />}</Private>} />
  <Route path="/rooms" element={<Private>{() => <Rooms />}</Private>} />
  <Route path="/rooms/:id" element={<Private>{() => <RoomPage />}</Private>} />
  <Route path="/join/:code" element={<Private>{() => <JoinRoom />}</Private>} />
  <Route path="/exams" element={<Private>{() => <Exams />}</Private>} />
  <Route path="/alerts" element={<Private>{user => <Alerts user={user} />}</Private>} />
  <Route path="/account" element={<Private>{user => <AccountPage user={user} />}</Private>} />
  <Route path="/privacy" element={<Privacy />} />
  <Route path="/verify" element={<VerifyPage />} />
  <Route path="/reset" element={<ResetPage />} />
  <Route path="*" element={<NotFound />} />
</Routes></SessionProvider></BrowserRouter></StrictMode>);
