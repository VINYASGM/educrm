# Live Channel Adapters (Deferred)

Option 1 (zero-card free tier) uses `CHANNEL_MODE=mock` with zero-cost sandbox adapters in `../mock/`.

When migrating to an India-region pilot, add live implementations conforming to `../types.ts`:
- `voice`: Plivo / Exotel masked WebRTC-PSTN bridge
- `whatsapp`: Meta Cloud API (with 24h CSW + template decay tracking)
- `sms`: TRAI DLT-registered Indian SMS gateway
- `email`: AWS SES (`ap-south-1`) or Postmark
- `video`: LiveKit / Daily browser-embedded room
- `web_chat` & `walk_in`: Same-origin EduCRM widget & kiosk intake
