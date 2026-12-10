# Ticket email (Apps Script)

`ticket-email.gs` is the OOO 0x04 ticket email. It's based on the Canva design "You got the ticket" (OOO · Open Canvas Movie Night · FLYERS, page 17). The ticket mailer (`ooo-ticket-mailer.gs`, an Apps Script web app) sends it after each paid ticket.

![Preview](ticket-email-preview.png)

## Use it
1. In the ooo-ticket-mailer Apps Script project, add a file named `ticket-email` and paste in `ticket-email.gs`.
2. Where the script sends the email, use the three functions. `ticket_type` is `single`, `double` or `group3`, and the old ids `standard` and `couple` also work:
   ```js
   const t = { name, ticket_no, ticket_type };
   MailApp.sendEmail({ to: email, subject: ticketEmailSubject(t), body: ticketEmailText(t), htmlBody: ticketEmailHtml(t), name: 'Out of Office' });
   ```
3. Send yourself one email in Paystack test mode before you deploy a new version.

## Notes
- The design is rebuilt in HTML instead of using the Canva image. The image has "GUEST NAME", "TICKET NO. 0001" and the old Sat 19 Dec / 6PM / Lekki details baked in.
  - As text, each buyer sees their own name, ticket number and admits.
  - It shows in Gmail, Apple Mail and Outlook.
  - It loads no images.
- To change the date, venue or links, edit `TICKET_EVENT` at the top of the file.
- Test: `node --test mailer/ticket-email.test.js` (part of `npm test`).
