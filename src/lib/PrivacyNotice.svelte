<script>
  const siteBase = import.meta.env.BASE_URL;
</script>

<div class="privacy-page">
  <div class="header">
    <button class="back-btn" on:click={() => window.location.hash = '#/'}>&larr; Back to Out of Office</button>
  </div>

  <article class="content">
    <p class="eyebrow">OUT OF OFFICE</p>
    <h1>Privacy notice</h1>
    <p class="updated">Last updated 4 December 2026</p>

    <h2>Who we are</h2>
    <p>Out of Office (Lagos) runs Out of Office events in Lagos. We are the controller of the personal data described here.</p>
    <p>For privacy questions and requests, send an Instagram direct message to <a href="https://www.instagram.com/outofoffice_ng/" target="_blank" rel="noopener noreferrer">@outofoffice_ng <span class="sr-only">(opens in a new tab)</span></a>.</p>

    <h2>What we collect when you buy a pass</h2>
    <ul>
      <li><strong>Name or alias</strong>, to put on your pass. Required.</li>
      <li><strong>Email address</strong>, to take payment and for Paystack's receipt. Required.</li>
      <li><strong>Pass choice</strong> (Single, Double or Group of 3) and the amount paid, recorded with your order.</li>
      <li><strong>Campaign tags</strong> from the link you came through (for example utm_source=instagram). They are kept in your browser for the session, then sent with your order. We use them only to count which posts lead to sales. They are not sold, and we do not use them for ad targeting on this site.</li>
    </ul>
    <p>Payment details are entered on Paystack's page. We never see or store your card number.</p>
    <p>Your pass is shown on this site once payment is confirmed. We do not email passes. You can look up your pass later with your payment reference, using the Find my pass form on this site.</p>
    <p><strong>Analytics.</strong> We use GoatCounter to count page views and video plays. It is not used for ads.</p>
    <p>GoatCounter records the country a visit comes from, not a precise location.</p>
    <p>We do not collect your contacts.</p>

    <h2>Why we use it</h2>
    <ul>
      <li>To sell you a pass and show it to you: this is the purchase you ask for.</li>
      <li>To keep records of payments: legal and accounting obligations.</li>
      <li>To count which campaigns work: our legitimate interest in running the event, with no effect on you beyond the count.</li>
    </ul>

    <h2>Who we share it with</h2>
    <ul>
      <li><strong>Paystack</strong> (payments). Paystack receives your email address, the amount, the pass choice and the payment reference. It processes your payment under its own privacy policy. It does not receive your name from us.</li>
      <li><strong>Cloudflare</strong>, which hosts our payment server and order store.</li>
      <li><strong>GoatCounter</strong>, which receives the analytics counts described above.</li>
      <li><strong>Spotify</strong>, which provides the mixtape playlist player. The player loads from Spotify when you scroll to the mixtape section, and Spotify receives your IP address when it loads.</li>
      <li><strong>GitHub Pages</strong>, which hosts this site. GitHub sees each visit to it.</li>
    </ul>

    <h2>How long we keep it</h2>
    <ul>
      <li>Order and payment records: 6 years.</li>
      <li>Analytics counts: 12 months.</li>
    </ul>
    <p>Once a year we delete order records older than 6 years and analytics older than 12 months.</p>

    <h2>Your rights</h2>
    <p>Under the Nigeria Data Protection Act 2023 you can ask to access, correct or delete your data, and to object to some uses. Send your request by Instagram direct message to <a href="https://www.instagram.com/outofoffice_ng/" target="_blank" rel="noopener noreferrer">@outofoffice_ng <span class="sr-only">(opens in a new tab)</span></a>. We reply within 30 days.</p>

    <h2>Choices we respect</h2>
    <ul>
      <li>If your browser sends Do Not Track or Global Privacy Control, analytics is not loaded.</li>
      <li>We do not load a Meta pixel on this site.</li>
    </ul>

    <h2>Changes</h2>
    <p>We update this notice when we change what we collect. The date at the top shows the latest version.</p>
    <p class="back-home"><a href={`${siteBase}`}>Back to the home page</a></p>
  </article>
</div>

<style>
  .privacy-page { min-height: 100vh; background: var(--bg); color: var(--ink); }
  .header { max-width: 720px; margin: 0 auto; padding: 24px 16px 0; }
  .back-btn { min-height: 44px; padding: 0 4px; background: none; border: 0; color: var(--ink); font: 600 14px var(--sans); cursor: pointer; text-decoration: underline; text-underline-offset: 4px; }
  .content { max-width: 720px; margin: 0 auto; padding: 16px 16px 72px; line-height: 1.7; }
  .eyebrow { margin: 0; font: 600 12px var(--sans); letter-spacing: 0.08em; color: var(--muted); }
  h1 { margin: 8px 0 4px; font: 400 clamp(30px, 6vw, 42px)/1.15 var(--serif); }
  h2 { margin: 36px 0 10px; font: 600 18px/1.3 var(--sans); }
  p, li { font-size: 15px; }
  .updated { margin: 0 0 8px; color: var(--muted); font-size: 14px; }
  ul { margin: 0 0 12px; padding-left: 20px; }
  li { margin-bottom: 8px; }
  a { color: var(--deep); }
  a:focus-visible, .back-btn:focus-visible { outline: 2px solid var(--deep); outline-offset: 3px; }
  .back-home { margin-top: 32px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
</style>
