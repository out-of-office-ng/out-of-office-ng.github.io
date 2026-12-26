<script>
  import { TIERS } from '../../api/paystack/tiers.js';
  const naira = (kobo) => `₦${(kobo / 100).toLocaleString('en-US')}`;
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { dialogDuration } from './motion.js';
  import { NEXT_EVENT, SALES_ENDED, NEXT_DATE } from './sales.js';
  let open = null;
  const questions = [
    { question: 'What is Out of Office?', answer: 'Out of Office is for anyone who wants to step outside their usual routine, discover new interests, build genuine connections, express themselves freely, or enjoy life beyond the everyday.' },
    ...(SALES_ENDED ? [
      { question: 'When and where is the next one?', answer: `${NEXT_DATE} The last one, ${NEXT_EVENT.code}, was on ${NEXT_EVENT.day}.` },
      { question: 'Can I still buy a pass?', answer: `No. ${NEXT_EVENT.code} is over and ticket sales are closed.` },
      { question: 'I bought a ticket and need help.', answer: 'Message us on Instagram at @outofoffice_ng.' },
    ] : [
      { question: 'When and where is the next one?', answer: `${NEXT_EVENT.when}, at ${NEXT_EVENT.venueFull}.` },
      { question: 'Can I buy a pass yet?', answer: `Yes. Passes for 0x04 are on sale: Single ${naira(TIERS.single.amountKobo)} (1 person), Double ${naira(TIERS.double.amountKobo)} (2 people), Group of 3 ${naira(TIERS.group3.amountKobo)} (3 people). The Paystack fee is added at checkout.` },
      { question: 'What should I bring, and how do I get there?', answer: `The venue is ${NEXT_EVENT.venueFull}. The programme and what to bring will be shared before the day. Previous editions do not confirm the plans for 0x04.` },
      { question: 'Refunds and transfers', answer: 'Passes are not refundable. You can pass yours on to a friend: tell us their name before the event, on Instagram at @outofoffice_ng.' },
    ]),
  ];
</script>

<section id="next-event" class="chapter next-event" aria-labelledby="next-event-title">
  <div class="next-inner">
    <div class="next-intro">
      {#if SALES_ENDED}
        <p class="eyebrow">WHAT'S NEXT</p>
        <h2 id="next-event-title">{NEXT_DATE}</h2>
        <p class="event-date">{NEXT_EVENT.code} was on {NEXT_EVENT.day}</p>
      {:else}
        <p class="eyebrow">WHAT WE KNOW ABOUT 0x04</p>
        <h2 id="next-event-title">Sunday 20 December, 4PM.<br />{NEXT_EVENT.venueShort}.</h2>
        <p class="event-date">{NEXT_EVENT.code} <span aria-hidden="true">·</span> {NEXT_EVENT.when}</p>
        <p class="intro">{NEXT_EVENT.venueFull}.</p>
      {/if}
    </div>
    <div class="faq">
      <h3>Before you switch off.</h3>
      {#each questions as item, i}
        <div class="faq-row" class:expanded={open === i}>
          <h4>
            <button id={`faq-question-${i}`} class="question" type="button" aria-expanded={open === i} aria-controls={`faq-answer-${i}`} on:click={() => open = open === i ? null : i}>
              <span class="number" aria-hidden="true">0{i + 1}</span>
              <span>{item.question}</span>
              <span class="indicator" aria-hidden="true">+</span>
            </button>
          </h4>
          {#if open === i}
            <div id={`faq-answer-${i}`} role="region" aria-labelledby={`faq-question-${i}`} transition:slide={{ duration: dialogDuration(250), easing: cubicOut }}>
              <p class="answer">{item.answer}</p>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  </div>
</section>

<style>
  .next-inner { max-width: 1140px; margin: auto; display: grid; grid-template-columns: 1fr 1fr; gap: clamp(40px, 7vw, 100px); }
  .event-date { margin: 28px 0 16px; font-size: 17px; font-weight: 500; }
  .event-date span { margin: 0 6px; }
  .intro { max-width: 380px; line-height: 1.8; color: var(--muted); }
  h3 { margin: 0 0 24px; font: 400 25px/1.3 var(--serif); }
  h4 { margin: 0; }
  .faq-row { border-top: 1px solid var(--border-soft-deep); }
  .faq-row:last-child { border-bottom: 1px solid var(--border-soft-deep); }
  .question { display: grid; grid-template-columns: 22px 1fr 20px; gap: 12px; align-items: center; width: 100%; padding: 23px 0; background: none; border: 0; color: var(--ink); font: 500 15px/1.5 var(--sans); text-align: left; cursor: pointer; }
  .question:hover { color: var(--deep); }
  .number { color: var(--muted); font-size: 10px; }
  .indicator { font-size: 25px; font-weight: 400; text-align: center; transition: transform 250ms ease; }
  .expanded .indicator { transform: rotate(45deg); }
  .answer { margin: 0; padding: 0 30px 24px 34px; color: var(--muted); font-size: 14px; line-height: 1.8; }
  @media (max-width: 760px) { .next-inner { grid-template-columns: minmax(0, 1fr); gap: 44px; } }
</style>
