# 2 Registering at a drive

**Nobody has to scan anything.** There are three ways in.

| The person | What happens |
|---|---|
| Has a phone | A nurse types their phone number or email and presses **Send link**. They open it, register, and get a queue number |
| Sees the poster | They open the address on it and choose the drive |
| Has no phone | A nurse presses **Walk-in** and registers them |

**Already booked or has a donor number?** The nurse presses **Check in** and types the donor number, national ID or passport. A camera button is there for someone who shows a donor card, but it is never needed.

**Good to know**
- The link works on the day of the drive only.
- It can be sent again after a minute, up to three times to one person for one drive.
- The number is erased from the message once it is sent. Sending a link does not add anyone to a list.
- Texts need an SMS account. Without one, use email or Walk-in.

*Code: `POST /nurse/events/:id/link`, `LinkSender` in `pages/drives.tsx`. Permission: `nurse.link` (nurse, KBBF). Test: "sends a person the link to register".*
