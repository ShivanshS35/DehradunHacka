import { Shell, useTitle } from "./shared";

export function Privacy() {
  useTitle("Privacy");
  return <Shell><main className="narrow"><div className="panel text"><h1>Privacy</h1>
    <h2>What we store</h2>
    <p>If you sign up: your email, a scrambled copy of your password that we can’t read back, your saved events, exams and alerts.</p>
    <p>If you check a link: the link and its report. Reports aren’t private. Anyone can open one, but nothing shows who checked it.</p>
    <h2>Cookies</h2>
    <p>One cookie keeps you signed in. There are no ads or tracking.</p>
    <h2>Limits on use</h2>
    <p>To stop abuse, we keep a scrambled form of your network address for a short time.</p>
    <h2>Deleting your data</h2>
    <p>Open Account and choose “Delete my account”. Your details, saved events, exams and alerts are removed straight away.</p>
  </div></main></Shell>;
}
