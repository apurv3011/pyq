import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../lib/PublicLayout';
import { CONTACT_EMAIL, UPDATED } from '../lib/site';

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  useEffect(() => { document.title = `${title} – QuestionHour`; window.scrollTo(0, 0); }, [title]);
  return (
    <PublicLayout>
      <main className="pq legal">
        <h1>{title}</h1>
        <p className="muted">Last updated {UPDATED}</p>
        {children}
      </main>
    </PublicLayout>
  );
}

const Contact = () => CONTACT_EMAIL
  ? <>email us at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></>
  : <>write to us in the Forum</>;

export function Privacy() {
  return (
    <Page title="Privacy Policy">
      <p>QuestionHour helps you practise previous-year questions for UPPCS, BPSC and other State PCS exams. This policy explains what we store about you, why, and how to remove it. It applies to the website and to the Android app, which shows the same website.</p>

      <h2>What we store</h2>
      <ul>
        <li><b>Your account.</b> Your name, a username, your email address or mobile number, and your password. The password is stored only as a scrambled hash (scrypt): nobody, including us, can read it. If you sign in with Google, we receive your Google account ID, name, email address and profile picture.</li>
        <li><b>Your profile, if you fill it in.</b> Bio, avatar, location, organisation, GitHub and LinkedIn names, target exam and exam date.</li>
        <li><b>Your practice.</b> The answers you give, quiz and exam results, time spent, notes, bookmarks and the questions you skip. This is what powers your stats, streaks, badges, Notebook and Smart Quiz.</li>
        <li><b>What you post.</b> Forum threads, replies, comments, votes, reactions and reports; who you follow; challenges you send or accept.</li>
        <li><b>A login cookie.</b> One cookie keeps you signed in. We do not use advertising or tracking cookies, and we do not run analytics or ads.</li>
        <li><b>Settings on your device.</b> Your light or dark theme and which badges you have already seen are kept in your browser, not on our servers.</li>
      </ul>

      <h2>How we use it</h2>
      <p>Only to run QuestionHour: to sign you in, save your progress, show your stats, send verification and password-reset codes to your email, run the Forum and Friends features, and keep the service safe from abuse. We do not sell your data or share it with advertisers.</p>

      <h2>Who else sees it</h2>
      <ul>
        <li><b>Other users</b> see your name, username, avatar, level and the profile details you fill in, your forum posts, and your score in challenges you take part in. Your answers, notes, bookmarks, email and mobile number stay private.</li>
        <li><b>Service providers</b> who run parts of QuestionHour for us: our hosting and database providers, the email service that delivers codes, and Google if you choose Google sign-in. They process data only to provide their service.</li>
        <li><b>The law:</b> we may disclose information if the law requires it.</li>
      </ul>
      <p>Share images of your results and badges are made on your own device. They leave it only when you choose to share them.</p>

      <h2>How long we keep it</h2>
      <p>For as long as you have an account. When you delete your account, we delete your account and all the data above from our database straight away, including your forum threads, posts and comments. Copies in our providers' backups expire on their normal schedule.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Edit or clear your profile at any time in Profile.</li>
        <li><Link to="/delete-account">Delete your account</Link> in the app (Profile → Delete account) or on the website.</li>
        <li>For a copy of your data or any other request, <Contact />.</li>
      </ul>

      <h2>Security</h2>
      <p>Connections use HTTPS, passwords are hashed, login cookies cannot be read by scripts, and repeated wrong passwords are slowed down. No system is perfectly secure, so use a password you do not use elsewhere.</p>

      <h2>Children</h2>
      <p>QuestionHour is meant for people preparing for competitive exams and is not directed at children under 13. If you believe a child under 13 has made an account, <Contact /> and we will delete it.</p>

      <h2>Changes</h2>
      <p>If we change this policy we will update the date above, and tell you in the app if the change is significant.</p>

      <h2>Contact</h2>
      <p>Questions about privacy? <Contact />.</p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms of Use">
      <p>By creating an account or using QuestionHour (the website and the Android app) you agree to these terms. If you do not agree, please do not use it.</p>

      <h2>The service</h2>
      <p>QuestionHour is a free practice tool with previous-year questions from UPPCS, BPSC and other State PCS exams, with answers, explanations, quizzes, stats and a community forum. We may change, add or remove features at any time.</p>

      <h2>Questions and answers</h2>
      <p>We work to get questions and answers right, but mistakes happen and official answer keys sometimes change. QuestionHour is a study aid, not an official source: check important answers against official papers and keys. If you spot an error, tell us in the question's discussion in the Forum.</p>

      <h2>Your account</h2>
      <ul>
        <li>Give accurate details and keep your password to yourself. You are responsible for what happens under your account.</li>
        <li>One person per account. Do not sign up in someone else's name.</li>
        <li>You can <Link to="/delete-account">delete your account</Link> at any time.</li>
      </ul>

      <h2>Forum and posts</h2>
      <p>You keep ownership of what you post, and you let us show it on QuestionHour. Please do not post anything that is illegal, abusive, hateful, sexually explicit, spam, someone else's private information, or material you do not have the right to share. Moderators may remove posts that break these rules, and we may close accounts that keep breaking them.</p>

      <h2>Fair use</h2>
      <p>Do not try to break, overload or get around the security of QuestionHour, and do not copy the question bank in bulk with scripts. Personal study, sharing links and sharing your own results are always fine.</p>

      <h2>No warranty</h2>
      <p>QuestionHour is provided as it is, without guarantees that it will always be available, error-free, or that it will help you pass an exam. As far as the law allows, we are not liable for any loss that comes from using it.</p>

      <h2>Ending</h2>
      <p>You can stop using QuestionHour whenever you like. We may suspend or close accounts that break these terms.</p>

      <h2>Changes</h2>
      <p>We may update these terms. If a change is significant we will tell you in the app; using QuestionHour after that means you accept the new terms.</p>

      <h2>Law</h2>
      <p>These terms are governed by the laws of India.</p>

      <h2>Contact</h2>
      <p>Questions? <Contact />. See also our <Link to="/privacy">Privacy Policy</Link>.</p>
    </Page>
  );
}
