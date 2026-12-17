// @ts-check
// All postal/contact details below are synthetic, never loaded from live settings.
import assert from "node:assert/strict";
import { suite, test as check } from "../scripts/run-tests.js";
import { renderNotificationEmail } from "../src/domain/notify-email.js";

const message = {
  subject: "You have a new friend request on AeroBeat",
  text: "Someone new is cheering you on. Open AeroBeat to say hello!",
  unsubscribeUrl: "https://example.test/unsubscribe?a=synthetic&t=test",
  postalAddress: "Gambit Games LLC, 123 Placeholder Street, Sample City, ZZ 00000",
};
suite("notification email");
const visibleText = (html) => html.split('<body')[1].replace(/<[^>]*>/g, '');

check("branded inline HTML has one labelled CTA, unsubscribe and no visible raw URLs", () => {
  const { html, text } = renderNotificationEmail(message);
  assert.match(html, /AeroBeat Michroma[^>]*skewX\(-12deg\)[^>]*>AEROBEAT<\/span>/);
  assert.match(html, /trace\.png/);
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

check("only nightly HTML folds escaped diagnostics after the first exact heading", () => {
  const marker = "\n\nTechnical details:\n";
  const text = `Check <queue>${marker}</pre> & https://example.test/log${marker}second`;
  const nightly = renderNotificationEmail({ ...message, text, opsNightly: true });
  assert.equal(nightly.text, text);
  assert.ok(nightly.html.includes("<div>Check &lt;queue&gt;</div><details><summary>Technical details</summary>"));
  assert.ok(nightly.html.includes(`&lt;/pre&gt; &amp; https://example.test/log${marker}second</pre></details>`));
  assert.match(nightly.html, /Internal operations/);
  assert.doesNotMatch(nightly.html, /Open AeroBeat|Unsubscribe|Placeholder Street/);
  assert.doesNotMatch(renderNotificationEmail({ ...message, text }).html, /<details/);
  const legacy = renderNotificationEmail({ ...message, opsNightly: true, text: "Check\nTechnical details:\nvisible" });
  assert.ok(legacy.html.includes("<div>Check<br>Technical details:<br>visible</div>"));
});

const company = "AeroBeat by Gambit Games LLC";
const address = "123 Placeholder Street, Suite 7, Sample City, ZZ 00000-1234";
const footer = (html) => html.split('<div style="max-width:520px')[1].split("</body>")[0];

for (const prefix of ["", "Gambit Games LLC, ", "Gambit Games, L.L.C.\n", "AeroBeat by Gambit Games LLC — ", "AeroBeat\nGambit Games LLC:\n"]) {
  check(`footer has two lines and strips only known leading identity (${JSON.stringify(prefix)})`, () => {
    const postalAddress = `${prefix}123 Placeholder Street,\nSuite 7\nSample City, ZZ 00000-1234`;
    const { html, text } = renderNotificationEmail({ ...message, postalAddress });
    const foot = footer(html);
    const lines = [...foot.matchAll(/<div(?: style="[^"]*")?>([^<]*)<\/div>/g)].map((m) => m[1]);
    assert.deepEqual(lines, [company, address]);
    assert.equal((foot.match(/Gambit Games LLC/g) ?? []).length, 1);
    assert.equal((foot.match(/123 Placeholder Street/g) ?? []).length, 1);
    assert.equal((text.match(/Gambit Games LLC/g) ?? []).length, 1);
    assert.equal((text.match(/123 Placeholder Street/g) ?? []).length, 1);
    assert.ok(text.endsWith(`${company}\n${address}`));
    assert.doesNotMatch(foot, /<br| · /);
    assert.match(foot, /font-size:14px;color:#41657B/);
    assert.equal((foot.match(/>Unsubscribe<\/a>/g) ?? []).length, 1);
  });
}

check("unrecognized leading identities and company-like street names retain all address components", () => {
  for (const postalAddress of [
    "Example Company LLC\n123 Placeholder Street\nSample City, ZZ 00000",
    "123 Gambit Games LLC Lane\nSample City, ZZ 00000",
    "Gambit Games LLC Plaza\nUnit 2\nSample City, ZZ 00000",
    "AeroBeat Boulevard\nUnit 2\nSample City, ZZ 00000",
    "Placeholder postal location",
  ]) {
    const { html, text } = renderNotificationEmail({ ...message, postalAddress });
    assert.ok(text.endsWith(`${company}\n${postalAddress.replace(/\n/g, ", ")}`));
    assert.ok(html.includes(postalAddress.replace(/\n/g, ", ")));
  }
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
  assert.doesNotMatch(result.html, /<script|<img src=x| href="[^"]*" onclick=/);
  assert.equal(result.html.match(/<img/g)?.length, 1);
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

check("only fixed shared brand assets; no tracking or unsafe unsubscribe links", () => {
  const { html } = renderNotificationEmail({ ...message, unsubscribeUrl: 'javascript:alert("test")' });
  assert.deepEqual([...html.matchAll(/(?:src="|url\(')([^'"]+)/g)].map(m => m[1]),
    ['michroma.ttf','exo2.ttf','barlow.ttf','trace.png'].map(name => `https://www.aerobeat-workouts.com/email/v1/${name}`));
  assert.doesNotMatch(html, /<script|<iframe|<link|@import|javascript:|>Unsubscribe<\/a>/i);
  assert.match(html, /role="presentation"/);
  assert.match(html, /style=/);
});


