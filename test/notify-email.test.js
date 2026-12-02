// @ts-check
// All postal/contact details below are synthetic, never loaded from live settings.
import assert from "node:assert/strict";
import { suite, test as check } from "../scripts/run-tests.js";
import { renderNotificationEmail } from "../src/domain/notify-email.js";

const message = {
  subject: "You have a new friend request on AeroBeat",
  text: "Someone new is cheering you on. Open AeroBeat to say hello!",
  unsubscribeUrl: "https://example.test/unsubscribe?a=synthetic&t=test",
  postalAddress: "Example Company LLC, 123 Placeholder Street, Sample City, ZZ 00000",
};
suite("notification email");
const visibleText = (html) => html.replace(/<[^>]*>/g, "");

check("branded inline HTML has one labelled CTA, unsubscribe and no visible raw URLs", () => {
  const { html, text } = renderNotificationEmail(message);
  assert.match(html, /Aero<span[^>]*>Beat<\/span>/);
  assert.match(html, /#1E5BD6/);
  assert.match(html, /#1BC6C6/);
  assert.match(html, /#F7FBFF/);
  assert.equal((html.match(/>Open AeroBeat<\/a>/g) ?? []).length, 1);
  assert.equal((html.match(/>Unsubscribe<\/a>/g) ?? []).length, 1);
  assert.ok(html.includes('href="https://example.test/unsubscribe?a=synthetic&amp;t=test"'));
  assert.doesNotMatch(visibleText(html), /https?:\/\//);
  assert.ok(text.startsWith(message.text));
  assert.ok(text.includes("Open AeroBeat: https://www.aerobeat-workouts.com/"));
  assert.ok(text.includes(`Unsubscribe: ${message.unsubscribeUrl}`));
});

check("small grey footer derives company and city and retains the entire address", () => {
  const { html, text } = renderNotificationEmail(message);
  assert.ok(html.includes("Example Company LLC · Sample City, ZZ"));
  assert.ok(html.includes(message.postalAddress));
  assert.ok(text.endsWith(message.postalAddress));
  assert.match(html, /font-size:11px;color:#737B84/);
});

check("multiline runtime address stays complete with a structured city summary", () => {
  const postalAddress = "Different Company Inc\n456 Synthetic Avenue\nOther City, YY 00001";
  const { html, text } = renderNotificationEmail({ ...message, postalAddress });
  assert.ok(html.includes("Different Company Inc · Other City, YY"));
  assert.ok(html.includes("Different Company Inc<br>456 Synthetic Avenue<br>Other City, YY 00001"));
  assert.ok(text.endsWith(postalAddress));
});

check("free-form address gets a generic business summary without losing full details", () => {
  const postalAddress = "Placeholder postal location";
  const { html, text } = renderNotificationEmail({ ...message, postalAddress });
  assert.ok(html.includes("Gambit Games LLC, Placeholder postal location"));
  assert.ok(text.endsWith("Gambit Games LLC, Placeholder postal location"));
  assert.doesNotMatch(html, / · /);
});

check("transactional notices preserve all plain text and paragraphs, without unsubscribe", () => {
  const notice = "NOTICE OF REMOVAL\n\nItem A: retained verbatim.\nItem B: counter-notice deadline.\n\nSigned: Example Claimant";
  const { text, html } = renderNotificationEmail({ ...message, text: notice, unsubscribeUrl: "" });
  assert.equal(text.slice(0, notice.length), notice);
  assert.ok(html.includes(notice.replace(/\n/g, "<br>")));
  assert.doesNotMatch(text, /Unsubscribe:/);
  assert.doesNotMatch(html, />Unsubscribe<\/a>/);
});

check("escapes subject, notice body, postal details and unsubscribe attributes", () => {
  const subject = '<script>alert("subject")</script>';
  const text = '<img src=x onerror="alert(1)"> & \'notice\'';
  const postalAddress = 'Example LLC, <street> & "city"';
  const unsubscribeUrl = 'https://example.test/unsubscribe?token=" onclick="alert(1)&x=<tag>';
  const result = renderNotificationEmail({ subject, text, postalAddress, unsubscribeUrl });
  assert.ok(result.html.includes("&lt;script&gt;alert(&quot;subject&quot;)&lt;/script&gt;"));
  assert.ok(result.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;notice&#39;"));
  assert.ok(result.html.includes("&lt;street&gt; &amp; &quot;city&quot;"));
  assert.ok(result.html.includes("token=&quot; onclick=&quot;alert(1)&amp;x=&lt;tag&gt;"));
  assert.doesNotMatch(result.html, /<script|<img| href="[^"]*" onclick=/);
  assert.ok(result.text.startsWith(text));
});

check("notice URLs remain intact in plain text and become labelled HTML links", () => {
  const text = "See the notice at https://example.test/notice?a=1&b=2.\nKeep this entire second paragraph.";
  const result = renderNotificationEmail({ ...message, text });
  assert.ok(result.text.startsWith(text));
  assert.ok(result.html.includes('href="https://example.test/notice?a=1&amp;b=2"'));
  assert.ok(result.html.includes(">View link</a>."));
  assert.ok(result.html.includes("Keep this entire second paragraph."));
  assert.doesNotMatch(visibleText(result.html), /https?:\/\//);
});

check("no remote assets or tracking and unsafe unsubscribe schemes are not linked", () => {
  const { html } = renderNotificationEmail({ ...message, unsubscribeUrl: 'javascript:alert("test")' });
  assert.doesNotMatch(html, /<img|<script|<iframe|<link|@import|url\(|javascript:|>Unsubscribe<\/a>/i);
  assert.match(html, /role="presentation"/);
  assert.match(html, /style=/);
});


