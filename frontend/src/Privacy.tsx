import { Shell, useTitle } from "./shared";

export function Privacy() {
  useTitle("Privacy");
  return <Shell><main className="narrow"><div className="panel text"><h1>Privacy</h1>
    <h2>What we store</h2>
    <p>If you sign up: your email, a scrambled copy of your password that we can’t read back, your saved events, exams and alerts.</p>
    <p>If you check a link: the link and its report. Reports aren’t private. Anyone can open one, but nothing shows who checked it.</p>
    <h2>Exam timetables</h2>
    <p>If you read exams from a file, your browser reads it on your own device. The file is never sent to us. We store only the exams you confirm.</p>
    <h2>AI</h2>
    <p>Some event pages are hard to read automatically. For those, we may send the page’s public text to Google’s Gemini AI, with email addresses and phone numbers removed where we spot them. Google may keep that text and use it to improve its products. We never send your account, saved events, exams or alerts.</p>
    <h2>Cookies</h2>
    <p>One cookie keeps you signed in. There are no ads or tracking.</p>
    <h2>Limits on use</h2>
    <p>To stop abuse, we keep a scrambled form of your network address for a short time.</p>
    <h2>Deleting your data</h2>
    <p>Open Account and choose “Delete my account”. Your details, saved events, exams and alerts are removed straight away.</p>
  </div></main></Shell>;
}
