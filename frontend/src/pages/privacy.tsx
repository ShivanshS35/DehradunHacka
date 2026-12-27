import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { useTitle } from "@/lib/hooks";

const Part = ({ title, children }: { title: string; children: ReactNode }) =>
  <section className="border-t py-7"><h2 className="text-xl font-semibold">{title}</h2><div className="mt-2 grid gap-3 text-soft">{children}</div></section>;

export function Privacy() {
  useTitle("Privacy");
  return <Shell><article className="mx-auto max-w-[68ch]"><h1 className="display mb-8 text-4xl sm:text-5xl">Privacy</h1>
    <Part title="What we store"><p>If you sign up: your email, a scrambled copy of your password that we can’t read back, your saved events, exams and alerts.</p>
      <p>If you check a link: the link and its report. Reports aren’t private. Anyone can open one, but nothing shows who checked it.</p></Part>
    <Part title="Team rooms"><p>People in a room see the name you chose there, your votes, your messages and the hackathons you add. They never see your email or your exams. If you choose to show when you’re busy, they see only “busy”, “free” or “no exams added” for each hackathon.</p>
      <p>Room messages are private to the room, but they aren’t end-to-end encrypted, so don’t share passwords or payment details. We keep the latest 300 in each room. Leaving a room removes your votes and messages from it.</p></Part>
    <Part title="Exam timetables"><p>If you read exams from a file, your browser reads it on your own device. If it’s a picture or a scan, we ask whether to send it to Google’s Gemini AI, which reads pictures better. It’s sent only if you say yes, and we don’t keep it. Google may keep it, have people look at it, and use it to improve its products, so crop out anything personal. Say no and it stays on your device. We store only the exams you confirm.</p></Part>
    <Part title="AI"><p>Some event pages are hard to read automatically. For those, we may send the page’s public text to Google’s Gemini AI, with email addresses and phone numbers removed where we spot them. Google may keep that text and use it to improve its products. We never send your account, saved events, exams or alerts.</p></Part>
    <Part title="Cookies"><p>One cookie keeps you signed in. There are no ads or tracking.</p></Part>
    <Part title="Limits on use"><p>To stop abuse, we keep a scrambled form of your network address for a short time.</p></Part>
    <Part title="Deleting your data"><p>Open Account and choose “Delete my account”. Your details, saved events, exams, alerts, and your votes and messages in rooms are removed straight away.</p></Part>
  </article></Shell>;
}
