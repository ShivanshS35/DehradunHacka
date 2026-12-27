import type { Report } from "./api";

const f = (value: string, key = value) => ({ value, key, url: "", where: "Event listing", quote: "" });

export const sample: Report = {
  id: 0, link: "https://example.com/events/codesprint-demo", official_url: "", url: "", title: "CodeSprint Demo 2027", organiser: "Sample Tech Club", reader: "sample",
  facts: { deadline: f("10 Mar 2027", "2027-03-10"), team: f("2–4"), fee: f("Free"), venue: f("Pune"), dates: f("13–14 Mar 2027", "2027-03-13/2027-03-14"), prize: f("₹50,000"), eligibility: f("College students") },
  rounds: [{ title: "Final round", start: "2027-03-13", end: "2027-03-14" }],
  mismatches: [{ field: "team", label: "Team size", a: { where: "Event listing", value: "2–4", url: "", quote: "" }, b: { where: "Organiser’s website", value: "1–3", url: "", quote: "Teams of 1 to 3 members" } }],
  compared: [{ where: "Organiser’s website", url: "" }], compare_note: "",
  questions: { missing: ["Travel and stay"], message: "Hi! I'd like to take part in CodeSprint Demo 2027. Before I register, could you please confirm:\n1. Is travel or stay covered for finalists?\n2. The team size is 2–4 in one place and 1–3 in another. Which one is correct?\n3. The venue is only given as Pune. Where exactly is it?\nThank you!" },
  places: [{ name: "Pune", exact: false, where: "Event listing" }],
  timeline: [
    { title: "Registration", when: "1 Feb – 10 Mar 2027", start: "2027-02-01", end: "2027-03-10", note: "" },
    { title: "Round 1: Idea submission", when: "1 Feb – 10 Mar 2027", start: "2027-02-01", end: "2027-03-10", note: "Submit a six-slide idea online." },
    { title: "Round 2: Final", when: "13 Mar, 09:00 – 14 Mar 2027, 18:00", start: "2027-03-13", end: "2027-03-14", note: "Shortlisted teams build and present in Pune." }],
  prizes: [
    { rank: "1st prize", amount: 25000, credit: 0, detail: "Certificate" }, { rank: "2nd prize", amount: 15000, credit: 0, detail: "Certificate" },
    { rank: "3rd prize", amount: 10000, credit: 0, detail: "Certificate" }],
  socials: [
    { kind: "Discord", chat: true, name: "Invite link", link: "", where: "Event listing" },
    { kind: "WhatsApp", chat: true, name: "Invite link", link: "", where: "Event listing" },
    { kind: "Instagram", chat: false, name: "@codesprintdemo", link: "", where: "Organiser’s website" }],
  history: { status: "ok", note: "Sample data.", found: 3, events: [{ title: "CodeSprint 2026", ended: "2026-03-15", url: "", entries: 0 }, { title: "Web Jam 2025", ended: "2025-09-07", url: "", entries: 0 }, { title: "CodeSprint 2025", ended: "2025-03-16", url: "", entries: 0 }] },
  changes: [{ label: "Venue", field: "venue", old: "Online", new: "Pune", at: "2027-02-21T09:00:00Z" }],
  clashes: [{ kind: "exam", round: "Final round", with: "Maths exam", start: "2027-03-14", end: "2027-03-14" }], exam_count: 1,
  saved: true, checked_at: "2027-02-22T09:00:00Z", first_seen: "2027-02-12T09:00:00Z",
};
