// Fixed first-party art only. All meaning, including the wordmark, survives blocked images and fonts.
const assets = 'https://www.aerobeat-workouts.com/email/v1/';
const fonts = `@font-face{font-family:'AeroBeat Michroma';src:url('${assets}michroma.ttf') format('truetype')}
@font-face{font-family:'AeroBeat Exo 2';font-style:italic;font-weight:600;src:url('${assets}exo2.ttf') format('truetype')}
@font-face{font-family:'AeroBeat Barlow';font-weight:300;src:url('${assets}barlow.ttf') format('truetype')}`;

/** Internal HTML fragments only. Escape all caller data before composition.
 * @param {string} category @param {string} title @param {string} content @param {string} [footer] */
export function emailCard(category, title, content, footer = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AeroBeat • ${title}</title><style>${fonts}</style></head>
<body style="margin:0;background:#E4EDF2;color:#0B3470;font:16px/1.55 'Segoe UI',Arial,sans-serif">
<table width="100%" role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:548px;margin:auto;border-radius:24px;background:white;overflow:hidden">
<tr><td style="background-color:#0B3470;background-image:linear-gradient(115deg,#0B3470,#1E5BD6);padding:20px 6%;color:#F7FBFF;border-bottom:4px solid #1BC6C6"><img alt="" width="52" height="52" src="${assets}trace.png" style="vertical-align:middle;margin-left:-6px"><span style="font-family:'AeroBeat Michroma',Arial,sans-serif;display:inline-block;transform:skewX(-12deg);font-size:19px;letter-spacing:1px;vertical-align:middle">AEROBEAT</span></td></tr>
<tr><td style="padding:30px 7% 34px;overflow-wrap:anywhere"><div style="font-family:'AeroBeat Exo 2',Arial,sans-serif;font-style:italic;font-weight:600;color:#1E5BD6;letter-spacing:1.6px;text-transform:uppercase;font-size:14px">${category}</div>
<h1 style="font-size:28px;line-height:1.18;letter-spacing:-.8px;margin:8px 0 14px">${title}</h1>${content}</td></tr></table>
<div style="max-width:520px;text-align:center;color:#41657B;margin:20px auto 0;font-size:14px;overflow-wrap:anywhere"><div style="font-family:'AeroBeat Barlow',Arial,sans-serif;font-weight:300;font-size:16px">AeroBeat by Gambit Games LLC</div>${footer}</div></td></tr></table></body></html>`;
}

// Cognito uses the same code template for sign-up, resend and password recovery.
export function renderVerificationEmail() {
  return emailCard('Account security', 'Your AeroBeat code', `<div>Enter this code in AeroBeat to confirm your email or reset your password.</div>
<div style="margin:24px 0 18px;padding:18px 0;background:#F7FBFF;border:1px solid #CFE0EA;border-radius:16px;text-align:center;font:bold 32px/1.3 monospace;letter-spacing:3px;color:#0B3470;white-space:nowrap">{####}</div>
<div style="color:#41657B;font-size:14px">Never share this code. If you didn’t request it, you can ignore this email.</div>`);
}
